import re

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.db.models.functions import Lower
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods

from apps.audit.service import write_audit_event

from .glossary import _positive_int, _read_json, _uuid, resolve_glossary
from .glossary_attributes import InvalidGlossaryAttribute, clean_name, valid_text
from .glossary_relation_types import (
    SYSTEM_RELATION_TYPES,
    system_relation_allowed,
    system_relation_catalog,
)
from .glossary_relations import relation_count, relation_directions, relation_type_payload
from .models import GlossaryRelation, GlossaryRelationDirection, GlossaryRelationType


class InvalidRelation(ValueError):
    def __init__(self, code="glossary_relation_invalid", status=400):
        self.code = code
        self.status = status


def _error(error):
    return JsonResponse({"error": error.code}, status=error.status)


def _public_id(value, code="glossary_relation_invalid"):
    try:
        return _uuid(value, code)
    except ValueError as exc:
        raise InvalidRelation(code) from exc


def _duplicate_error(error):
    constraint = getattr(getattr(error.__cause__, "diag", None), "constraint_name", None)
    if constraint != "unique_glossary_relation_direction":
        raise error
    return _error(InvalidRelation("glossary_relation_duplicate", 409))


def _article_summary(article):
    return {
        "id": str(article.public_id),
        "title": article.title,
        "categoryId": str(article.category.public_id),
        "categoryKey": article.category.system_key or None,
        "categoryName": article.category.name,
        "categoryPosition": article.category.position,
    }


def _direction_payload(direction, reverse):
    return {
        "id": str(direction.relation.public_id),
        "target": _article_summary(direction.target),
        "type": relation_type_payload(direction),
        "reverseType": relation_type_payload(reverse) if reverse is not None else None,
        "description": direction.relation.description,
        "color": direction.color,
        "reverseColor": reverse.color if reverse is not None else None,
        "revision": direction.relation.revision,
    }


def _context(request, manuscript_id, article_id):
    if not request.user.is_authenticated:
        raise InvalidRelation("authentication_required", 401)
    manuscript, glossary = resolve_glossary(manuscript_id, request.user, create=False)
    if glossary is None:
        raise InvalidRelation("manuscript_not_found", 404)
    return manuscript, glossary, _target(glossary, article_id)


def _target(glossary, public_id):
    article = glossary.articles.select_related("category").filter(public_id=public_id).first()
    if article is None:
        raise InvalidRelation("glossary_article_not_found", 404)
    return article


def _check_distinct(source, target):
    if source.pk == target.pk:
        raise InvalidRelation("glossary_relation_self")


def _type_for(glossary, source, target, value, existing=None):
    if not isinstance(value, dict):
        raise InvalidRelation()
    pair = {
        "glossary": glossary,
        "source_category_uuid": source.category.public_id,
        "target_category_uuid": target.category.public_id,
    }
    if set(value) == {"name"}:
        try:
            name, normalized = clean_name(value["name"], 80)
        except InvalidGlossaryAttribute as exc:
            raise InvalidRelation("glossary_relation_type_name") from exc
        custom, _created = GlossaryRelationType.objects.get_or_create(
            **pair, normalized_name=normalized, defaults={"name": name},
        )
        return str(custom.public_id), custom
    key = value.get("key")
    if set(value) != {"key"} or not isinstance(key, str):
        raise InvalidRelation()
    if existing is not None and existing.type_key == key:
        return key, existing.custom_type
    if key in SYSTEM_RELATION_TYPES:
        if not system_relation_allowed(key, source.category.system_key, target.category.system_key):
            raise InvalidRelation("glossary_relation_type_invalid")
        return key, None
    custom = GlossaryRelationType.objects.filter(
        **pair, public_id=_public_id(key, "glossary_relation_type_invalid"),
    ).first()
    if custom is None:
        raise InvalidRelation("glossary_relation_type_invalid")
    return str(custom.public_id), custom


def _appearance(value):
    description = value.get("description", "")
    if not valid_text(description, 4000):
        raise InvalidRelation("glossary_relation_description_invalid")
    return description.strip(), _color(value.get("color", ""))


def _color(color):
    if not isinstance(color, str) or (color and not re.fullmatch(r"#[0-9a-fA-F]{6}", color)):
        raise InvalidRelation("glossary_relation_color_invalid")
    return color.lower()


def _reverse_color_override(payload, primary_color, primary_type, reverse_type):
    if "reverseColor" not in payload:
        return None
    color = _color(payload["reverseColor"])
    return None if primary_type == reverse_type or color == primary_color else color


def _lock_articles(glossary, *articles):
    article_ids = {article.pk for article in articles}
    locked = {
        article.pk: article
        for article in glossary.articles.select_related("category").filter(pk__in=article_ids)
        .order_by("pk").select_for_update(of=("self",), no_key=True)
    }
    if locked.keys() != article_ids:
        raise InvalidRelation("glossary_article_not_found", 404)
    return tuple(locked[article.pk] for article in articles)


def _write_direction(relation, source, target, relation_type, existing=None, color_override=None):
    type_key, custom_type = relation_type
    if existing is None:
        return relation.directions.create(
            source=source, target=target, type_key=type_key, custom_type=custom_type,
            color_override=color_override,
        )
    existing.source = source
    existing.target = target
    existing.type_key = type_key
    existing.custom_type = custom_type
    existing.color_override = color_override
    existing.save(update_fields=["source", "target", "type_key", "custom_type", "color_override"])
    return existing


def _audit(request, manuscript, relation_ids, action):
    write_audit_event(
        request,
        "manuscript.glossary_relations_updated",
        actor=request.user,
        subject=f"manuscript:{manuscript.public_id}",
        payload={"action": action, "relationIds": [str(value) for value in relation_ids]},
    )


@require_http_methods(["GET"])
def glossary_relation_targets(request, manuscript_id, article_id):
    try:
        _manuscript, glossary, source = _context(request, manuscript_id, article_id)
        articles = glossary.articles.exclude(pk=source.pk).select_related("category")
        if category := request.GET.get("categoryId"):
            category_id = _public_id(category, "glossary_category_id_invalid")
            articles = articles.filter(category__public_id=category_id)
        if search := request.GET.get("search", "").strip():
            articles = articles.filter(title__icontains=search[:240])
        page = _positive_int(request.GET.get("page"), 1, 1000000)
        size = 25
        items = list(articles.order_by(Lower("title"), "pk")[(page - 1) * size:page * size + 1])
        return JsonResponse({
            "items": [_article_summary(item) for item in items[:size]],
            "hasMore": len(items) > size,
        })
    except InvalidRelation as exc:
        return _error(exc)


@require_http_methods(["GET"])
def glossary_relation_types(request, manuscript_id, article_id):
    try:
        _manuscript, glossary, source = _context(request, manuscript_id, article_id)
        target = _target(glossary, _public_id(request.GET.get("targetId")))
        _check_distinct(source, target)
        source_id = source.category.public_id
        target_id = target.category.public_id
        custom = glossary.custom_relation_types.filter(
            Q(source_category_uuid=source_id, target_category_uuid=target_id)
            | Q(source_category_uuid=target_id, target_category_uuid=source_id)
        ).order_by("normalized_name")
        return JsonResponse({
            "systemTypes": system_relation_catalog(
                source.category.system_key, target.category.system_key,
            ),
            "reverseSystemTypes": system_relation_catalog(
                target.category.system_key, source.category.system_key,
            ),
            "customTypes": [
                {
                    "key": str(item.public_id),
                    "name": item.name,
                    "sourceCategoryId": str(item.source_category_uuid),
                    "targetCategoryId": str(item.target_category_uuid),
                }
                for item in custom
            ],
        })
    except InvalidRelation as exc:
        return _error(exc)


@require_http_methods(["GET", "POST"])
def glossary_article_relations(request, manuscript_id, article_id):
    try:
        manuscript, glossary, source = _context(request, manuscript_id, article_id)
        if request.method == "GET":
            if request.GET.get("countOnly") == "1":
                return JsonResponse({"count": relation_count(source)})
            relation_ids = GlossaryRelationDirection.objects.filter(source=source).values(
                "relation_id"
            )
            rows = list(relation_directions().filter(relation_id__in=relation_ids))
            reverse = {row.relation_id: row for row in rows if row.target_id == source.pk}
            return JsonResponse({
                "items": [
                    _direction_payload(row, reverse.get(row.relation_id))
                    for row in rows if row.source_id == source.pk
                ],
            })
        payload = _read_json(request)
        if not isinstance(payload, dict) or set(payload) - {
            "targetId", "type", "reverseType", "description", "color",
            "independent", "reverseColor",
        }:
            raise InvalidRelation()
        target = _target(glossary, _public_id(payload.get("targetId")))
        _check_distinct(source, target)
        with transaction.atomic():
            source, target = _lock_articles(glossary, source, target)
            primary_type = _type_for(glossary, source, target, payload.get("type"))
            description, color = _appearance(payload)
            reverse_value = payload.get("reverseType")
            independent = payload.get("independent")
            if "reverseColor" in payload and (reverse_value is None or independent is not None):
                raise InvalidRelation()
            if independent is not None and (
                not isinstance(independent, dict) or reverse_value is None
                or set(independent) - {"description", "color"}
            ):
                raise InvalidRelation()
            relation = GlossaryRelation.objects.create(
                source=source, target=target, description=description, color=color,
            )
            direction = _write_direction(relation, source, target, primary_type)
            reverse = None
            if reverse_value is not None:
                reverse_type = _type_for(glossary, target, source, reverse_value)
                reverse_relation = relation
                reverse_override = _reverse_color_override(
                    payload, color, primary_type[0], reverse_type[0],
                )
                if independent is not None:
                    reverse_description, reverse_color = _appearance(independent)
                    reverse_relation = GlossaryRelation.objects.create(
                        source=target, target=source,
                        description=reverse_description, color=reverse_color,
                    )
                reverse = _write_direction(
                    reverse_relation, target, source, reverse_type, color_override=reverse_override,
                )
            ids = [relation.public_id]
            if reverse is not None and reverse.relation_id != relation.pk:
                ids.append(reverse.relation.public_id)
            _audit(request, manuscript, ids, "created")
        item = _direction_payload(direction, reverse if independent is None else None)
        return JsonResponse({"item": item}, status=201)
    except InvalidRelation as exc:
        return _error(exc)
    except IntegrityError as exc:
        return _duplicate_error(exc)


@require_http_methods(["PATCH", "DELETE"])
def glossary_article_relation(request, manuscript_id, article_id, relation_id):
    try:
        manuscript, glossary, source = _context(request, manuscript_id, article_id)
        existing = relation_directions().filter(
            source=source, relation__public_id=relation_id,
        ).first()
        if existing is None:
            raise InvalidRelation("glossary_relation_not_found", 404)
        payload = _read_json(request)
        allowed = {"revision"} if request.method == "DELETE" else {
            "revision", "type", "reverseType", "description", "color", "reverseColor", "targetId",
        }
        if (
            not isinstance(payload, dict) or set(payload) - allowed
            or type(payload.get("revision")) is not int
        ):
            raise InvalidRelation()
        previous_target = existing.target
        target = (
            _target(glossary, _public_id(payload["targetId"]))
            if "targetId" in payload else previous_target
        )
        _check_distinct(source, target)
        with transaction.atomic():
            source, previous_target, target = _lock_articles(
                glossary, source, previous_target, target,
            )
            relation = GlossaryRelation.objects.filter(pk=existing.relation_id).first()
            if relation is None:
                raise InvalidRelation("glossary_relation_not_found", 404)
            directions = {
                row.source_id: row for row in relation.directions.select_related("custom_type")
            }
            primary = directions.get(source.pk)
            if (
                relation.revision != payload["revision"]
                or primary is None
                or primary.target_id != previous_target.pk
            ):
                raise InvalidRelation("glossary_relation_conflict", 409)
            if request.method == "DELETE":
                relation.delete()
                _audit(request, manuscript, [relation_id], "deleted")
                return JsonResponse({"deleted": True})
            moving = target.pk != previous_target.pk
            description, color = _appearance(payload)
            primary_type = _type_for(
                glossary, source, target, payload.get("type"), None if moving else primary,
            )
            direction = _write_direction(relation, source, target, primary_type, primary)
            reverse = directions.get(previous_target.pk)
            reverse_value = payload.get("reverseType")
            if reverse_value is None and "reverseColor" in payload:
                raise InvalidRelation()
            if reverse_value is not None:
                reverse_type = _type_for(
                    glossary, target, source, reverse_value, None if moving else reverse,
                )
                reverse_override = _reverse_color_override(
                    payload, color, primary_type[0], reverse_type[0],
                )
                reverse = _write_direction(
                    relation, target, source, reverse_type, reverse,
                    color_override=reverse_override,
                )
            elif reverse is not None:
                reverse.delete()
                reverse = None
            relation.description = description
            relation.color = color
            relation.revision += 1
            update_fields = ["description", "color", "revision"]
            if moving:
                # The editor may have opened either direction of the shared relation.
                endpoint = "source" if relation.source_id == previous_target.pk else "target"
                setattr(relation, endpoint, target)
                update_fields.append(endpoint)
            relation.save(update_fields=update_fields)
            direction.relation = relation
            if reverse is not None:
                reverse.relation = relation
            _audit(request, manuscript, [relation_id], "updated")
        return JsonResponse({"item": _direction_payload(direction, reverse)})
    except InvalidRelation as exc:
        return _error(exc)
    except IntegrityError as exc:
        return _duplicate_error(exc)
