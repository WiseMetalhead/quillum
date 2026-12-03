from django.db import transaction
from django.db.models import Max
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods

from apps.audit.service import write_audit_event

from .glossary import _read_json, resolve_glossary
from .glossary_attributes import (
    CHOICE_KINDS,
    CUSTOM_KINDS,
    MAX_FIELDS,
    MAX_OPTIONS,
    InvalidGlossaryAttribute,
    article_attributes_payload,
    clean_name,
    custom_name,
    definition_payload,
    locked_attribute_articles,
    parse_uuid,
    reference_ids,
    set_article_values,
    validate_value,
)
from .models import GlossaryAttributeDefinition

_PUBLIC_ERROR_CODES = {
    "authentication_required",
    "glossary_article_not_found",
    "glossary_attribute_delete_confirmation",
    "glossary_attribute_duplicate_name",
    "glossary_attribute_duplicate_option",
    "glossary_attribute_field_limit",
    "glossary_attribute_invalid_definition",
    "glossary_attribute_invalid_name",
    "glossary_attribute_invalid_target",
    "glossary_attribute_invalid_value",
    "glossary_attribute_not_found",
    "glossary_attribute_option_in_use",
    "glossary_attribute_option_limit",
    "glossary_attribute_option_not_found",
    "glossary_attribute_system_immutable",
    "glossary_category_not_found",
    "manuscript_not_found",
}


def _safe_error_code(code):
    if isinstance(code, str) and code in _PUBLIC_ERROR_CODES:
        return code
    return "invalid_request"


def _error(code, status=400):
    return JsonResponse({"error": _safe_error_code(code)}, status=status)


def _scope(request, manuscript_id):
    if not request.user.is_authenticated:
        return None, _error("authentication_required", 401)
    _manuscript, glossary = resolve_glossary(manuscript_id, request.user, create=False)
    if glossary is None:
        return None, _error("manuscript_not_found", 404)
    return glossary, None


def _audit(request, subject, action, field_ids):
    write_audit_event(
        request,
        "manuscript.glossary_attributes_updated",
        actor=request.user,
        subject=subject,
        payload={"action": action, "fieldIds": [str(field_id) for field_id in field_ids]},
    )


@require_http_methods(["GET", "POST"])
def glossary_category_attributes(request, manuscript_id, category_id):
    glossary, error = _scope(request, manuscript_id)
    if error is not None:
        return error
    if request.method == "GET":
        category = glossary.categories.filter(public_id=category_id).first()
        if category is None:
            return _error("glossary_category_not_found", 404)
        fields = category.attribute_definitions.prefetch_related("options")
        return JsonResponse({"fields": [definition_payload(field) for field in fields]})

    payload = _read_json(request)
    if (
        payload is None or set(payload) != {"name", "kind"}
        or not isinstance(payload["kind"], str) or payload["kind"] not in CUSTOM_KINDS
    ):
        return _error("glossary_attribute_invalid_definition")
    with transaction.atomic():
        category = glossary.categories.select_for_update().filter(public_id=category_id).first()
        if category is None:
            return _error("glossary_category_not_found", 404)
        try:
            name, normalized = custom_name(category, payload["name"])
        except InvalidGlossaryAttribute as exc:
            return _error(str(exc))
        definitions = category.attribute_definitions
        if definitions.count() >= MAX_FIELDS:
            return _error("glossary_attribute_field_limit")
        if definitions.filter(normalized_name=normalized).exists():
            return _error("glossary_attribute_duplicate_name", 409)
        position = definitions.aggregate(last=Max("position"))["last"]
        field = definitions.create(
            name=name, normalized_name=normalized, kind=payload["kind"],
            position=position + 1 if position is not None else 0,
        )
        _audit(request, f"glossary-category:{category_id}", "field_added", [field.public_id])
    return JsonResponse({"field": definition_payload(field)}, status=201)


@require_http_methods(["PATCH", "DELETE"])
def glossary_category_attribute(request, manuscript_id, category_id, field_id):
    glossary, error = _scope(request, manuscript_id)
    if error is not None:
        return error
    with transaction.atomic():
        category = glossary.categories.select_for_update().filter(public_id=category_id).first()
        if category is None:
            return _error("glossary_category_not_found", 404)
        field = (
            category.attribute_definitions.select_for_update().filter(public_id=field_id).first()
        )
        if field is None:
            return _error("glossary_attribute_not_found", 404)
        subject = f"glossary-category:{category_id}"
        payload = _read_json(request)
        if request.method == "DELETE":
            if field.system_key:
                return _error("glossary_attribute_system_immutable")
            if payload != {"confirm": True} or payload["confirm"] is not True:
                return _error("glossary_attribute_delete_confirmation", 409)
            field.delete()
            _audit(request, subject, "field_deleted", [field_id])
            return JsonResponse({"deleted": True})
        if field.system_key:
            if payload is None or set(payload) != {"hidden"} or type(payload["hidden"]) is not bool:
                return _error("glossary_attribute_system_immutable")
            field.is_hidden = payload["hidden"]
            field.save(update_fields=["is_hidden"])
        else:
            if payload is None or set(payload) != {"name"}:
                return _error("glossary_attribute_invalid_definition")
            try:
                name, normalized = custom_name(category, payload["name"])
            except InvalidGlossaryAttribute as exc:
                return _error(str(exc))
            siblings = category.attribute_definitions.exclude(id=field.id)
            if siblings.filter(normalized_name=normalized).exists():
                return _error("glossary_attribute_duplicate_name", 409)
            field.name = name
            field.normalized_name = normalized
            field.save(update_fields=["name", "normalized_name"])
        _audit(request, subject, "field_updated", [field_id])
    return JsonResponse({"field": definition_payload(field)})


def _change_option(request, manuscript_id, category_id, field_id, option_id=None):
    glossary, error = _scope(request, manuscript_id)
    if error is not None:
        return error
    with transaction.atomic():
        field = GlossaryAttributeDefinition.objects.select_for_update(of=("self",)).filter(
            public_id=field_id, category__public_id=category_id, category__glossary=glossary,
        ).first()
        if field is None:
            return _error("glossary_attribute_not_found", 404)
        if field.kind not in CHOICE_KINDS:
            return _error("glossary_attribute_invalid_definition")
        options = field.options.all()
        option = options.filter(public_id=option_id).first() if option_id else None
        if option_id and option is None:
            return _error("glossary_attribute_option_not_found", 404)
        subject = f"glossary-category:{category_id}"
        if request.method == "DELETE":
            option_key = str(option.public_id)
            if any(
                option_key in value if isinstance(value, list) else option_key == value
                for value in field.article_values.values_list("value", flat=True).iterator()
            ):
                return _error("glossary_attribute_option_in_use", 409)
            option.delete()
            _audit(request, subject, "option_deleted", [field_id])
            return JsonResponse({"field": definition_payload(field)})
        payload = _read_json(request)
        if payload is None or set(payload) != {"name"}:
            return _error("glossary_attribute_invalid_name")
        try:
            name, normalized = clean_name(payload["name"], 120)
        except InvalidGlossaryAttribute as exc:
            return _error(str(exc))
        matching = options.filter(normalized_name=normalized)
        if (matching.exclude(id=option.id) if option else matching).exists():
            return _error("glossary_attribute_duplicate_option", 409)
        if option is None:
            if options.count() >= MAX_OPTIONS:
                return _error("glossary_attribute_option_limit")
            option = field.options.create(name=name, normalized_name=normalized)
        else:
            option.name = name
            option.normalized_name = normalized
            option.save(update_fields=["name", "normalized_name"])
        action = "option_added" if option_id is None else "option_updated"
        _audit(request, subject, action, [field_id])
        return JsonResponse(
            {"field": definition_payload(field), "optionId": str(option.public_id)},
            status=201 if option_id is None else 200,
        )


@require_http_methods(["POST"])
def glossary_attribute_options(request, manuscript_id, category_id, field_id):
    return _change_option(request, manuscript_id, category_id, field_id)


@require_http_methods(["PATCH", "DELETE"])
def glossary_attribute_option(request, manuscript_id, category_id, field_id, option_id):
    return _change_option(request, manuscript_id, category_id, field_id, option_id)


@require_http_methods(["GET", "PATCH"])
def glossary_article_attributes(request, manuscript_id, article_id):
    glossary, error = _scope(request, manuscript_id)
    if error is not None:
        return error
    article = glossary.articles.select_related("category").filter(public_id=article_id).first()
    if article is None:
        return _error("glossary_article_not_found", 404)
    if request.method == "GET":
        return JsonResponse(article_attributes_payload(article))
    payload = _read_json(request)
    if (
        payload is None or set(payload) != {"revision", "values"}
        or type(payload["revision"]) is not int or payload["revision"] < 0
        or not isinstance(payload["values"], dict) or not 1 <= len(payload["values"]) <= MAX_FIELDS
    ):
        return _error("glossary_attribute_invalid_value")
    try:
        submitted = {parse_uuid(field_id): value for field_id, value in payload["values"].items()}
        if len(submitted) != len(payload["values"]):
            raise InvalidGlossaryAttribute("glossary_attribute_invalid_value")
        with transaction.atomic():
            definitions = {
                field.public_id: field
                for field in article.category.attribute_definitions.filter(
                    public_id__in=submitted, is_hidden=False,
                ).order_by("id").select_for_update().prefetch_related("options")
            }
            references = {
                field_id: reference_ids(field.kind, submitted[field_id])
                for field_id, field in definitions.items()
            }
            ids = {target_id for ref_ids in references.values() for target_id in ref_ids}
            targets = locked_attribute_articles(glossary, {article_id, *ids})
            locked_article = targets.get(article_id)
            if locked_article is None:
                return _error("glossary_article_not_found", 404)
            if (
                locked_article.attributes_revision != payload["revision"]
                or locked_article.category_id != article.category_id
            ):
                return JsonResponse(
                    {
                        "error": "glossary_attribute_conflict",
                        **article_attributes_payload(locked_article),
                    },
                    status=409,
                )
            if definitions.keys() != submitted.keys():
                return JsonResponse(
                    {
                        "error": "glossary_attribute_unavailable",
                        **article_attributes_payload(locked_article),
                    },
                    status=409,
                )
            validated = [
                (
                    field,
                    *validate_value(
                        field, submitted[field_id], references[field_id], locked_article, targets
                    ),
                )
                for field_id, field in definitions.items()
            ]
            if set_article_values(locked_article, validated):
                _audit(request, f"glossary-article:{article_id}", "values_updated", submitted)
            return JsonResponse(article_attributes_payload(locked_article))
    except InvalidGlossaryAttribute as exc:
        return _error(str(exc))
