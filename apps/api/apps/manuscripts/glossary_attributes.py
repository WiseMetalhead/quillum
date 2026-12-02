from __future__ import annotations

import unicodedata
import uuid
from datetime import date

from django.db.models import Prefetch

from .models import (
    GlossaryArticle,
    GlossaryArticleAttributeValue,
    GlossaryAttributeArticleReference,
    GlossaryAttributeDefinition,
    GlossaryCategory,
)

Kind = GlossaryAttributeDefinition.Kind
CHOICE_KINDS = {Kind.CHOICE, Kind.MULTIPLE_CHOICE}
CUSTOM_KINDS = set(Kind.values) - {Kind.TEXT_OR_ARTICLE}
CHARACTER_FIELDS = (
    ("age", Kind.TEXT, "Age", "Возраст"),
    ("race", Kind.TEXT_OR_ARTICLE, "Race", "Раса"),
    ("gender", Kind.TEXT, "Gender", "Пол"),
    ("status", Kind.TEXT, "Status", "Статус"),
    ("occupation", Kind.TEXT, "Occupation", "Род занятий"),
)

MAX_FIELDS = 100
MAX_OPTIONS = 100
MAX_ITEMS = 100
MAX_TEXT = 2_000


class InvalidGlossaryAttribute(ValueError):
    pass


def seed_character_attributes(category: GlossaryCategory) -> None:
    GlossaryAttributeDefinition.objects.bulk_create(
        [
            GlossaryAttributeDefinition(
                category=category, system_key=key, kind=kind, position=position
            )
            for position, (key, kind, _, _) in enumerate(CHARACTER_FIELDS)
        ],
        ignore_conflicts=True,
    )


def attribute_name(definition, language):
    if definition.system_key:
        for key, _, en, ru in CHARACTER_FIELDS:
            if key == definition.system_key:
                return ru if language == "ru" else en
    return definition.name


def valid_text(value, limit):
    if not isinstance(value, str) or len(value) > limit or "\x00" in value:
        return False
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        return False
    return True


def clean_name(value, limit):
    if isinstance(value, str):
        name = " ".join(value.split())
        normalized = unicodedata.normalize("NFKC", name).casefold()
        if name and valid_text(name, limit) and len(normalized.encode("utf-8")) <= 1_024:
            return name, normalized
    raise InvalidGlossaryAttribute("glossary_attribute_invalid_name")


def custom_name(category, value):
    name, normalized = clean_name(value, 80)
    if category.system_key == "characters" and any(
        normalized in {en.casefold(), ru.casefold()} for _, _, en, ru in CHARACTER_FIELDS
    ):
        raise InvalidGlossaryAttribute("glossary_attribute_duplicate_name")
    return name, normalized


def definition_payload(definition):
    return {
        "id": str(definition.public_id),
        "systemKey": definition.system_key or None,
        "name": definition.name,
        "kind": definition.kind,
        "hidden": definition.is_hidden,
        "options": [
            {"id": str(option.public_id), "name": option.name}
            for option in definition.options.all()
        ],
    }


def attribute_values(queryset):
    return queryset.select_related("definition").prefetch_related(
        "definition__options",
        Prefetch(
            "article_references",
            queryset=GlossaryAttributeArticleReference.objects.select_related("target"),
        ),
    )


def ordered_attribute_values():
    return attribute_values(GlossaryArticleAttributeValue.objects.all()).order_by(
        "definition__position", "id"
    )


def value_payload(row):
    references = [
        {"id": str(reference.target.public_id), "title": reference.target.title}
        for reference in row.article_references.all()
    ]
    if row.definition.kind == Kind.ARTICLE_LIST:
        return references
    if row.definition.kind == Kind.ARTICLE:
        return references[0] if references else None
    if row.definition.kind == Kind.TEXT_OR_ARTICLE:
        if references:
            return {"article": references[0]}
        return {"text": row.value} if row.value is not None else None
    return row.value


def article_attributes_payload(article):
    definitions = article.category.attribute_definitions.all().prefetch_related("options")
    values = {
        row.definition_id: value_payload(row)
        for row in attribute_values(article.attribute_values.all())
    }
    return {
        "revision": article.attributes_revision,
        "fields": [
            {**definition_payload(definition), "value": values.get(definition.id)}
            for definition in definitions
            if not definition.is_hidden
        ],
    }


def article_reference_sources(article, *, race_only=False):
    references = article.incoming_attribute_references
    if race_only:
        references = references.filter(value__definition__system_key="race")
    return list(
        references.order_by("value__article__title", "value__article__public_id")
        .values_list("value__article__public_id", "value__article__title")
        .distinct()
    )


def parse_uuid(value):
    if isinstance(value, str):
        try:
            return uuid.UUID(value)
        except ValueError:
            pass
    raise InvalidGlossaryAttribute("glossary_attribute_invalid_value")


def reference_ids(kind, value):
    if value is None:
        return []
    if kind == Kind.ARTICLE:
        return [parse_uuid(value)]
    if kind == Kind.ARTICLE_LIST:
        return parse_id_list(value)
    if kind == Kind.TEXT_OR_ARTICLE and isinstance(value, dict) and set(value) == {"articleId"}:
        return [parse_uuid(value["articleId"])]
    return []


def parse_id_list(value):
    if not isinstance(value, list) or len(value) > MAX_ITEMS:
        raise InvalidGlossaryAttribute("glossary_attribute_invalid_value")
    ids = [parse_uuid(item) for item in value]
    if len(set(ids)) != len(ids):
        raise InvalidGlossaryAttribute("glossary_attribute_invalid_value")
    return ids


def validate_value(definition, value, references, article, targets):
    if value is None:
        return None, []
    kind = definition.kind
    if kind == Kind.TEXT:
        if valid_text(value, MAX_TEXT):
            return value.strip() or None, []
    elif kind == Kind.NUMBER:
        if type(value) in (float, int) and abs(value) <= 9_007_199_254_740_991:
            return value, []
    elif kind == Kind.DATE:
        if isinstance(value, str):
            try:
                if date.fromisoformat(value).isoformat() == value:
                    return value, []
            except ValueError:
                pass
    elif kind == Kind.BOOLEAN:
        if isinstance(value, bool):
            return value, []
    elif kind in CHOICE_KINDS:
        ids = parse_id_list(value) if kind == Kind.MULTIPLE_CHOICE else [parse_uuid(value)]
        options = [str(option.public_id) for option in definition.options.all()]
        selected = {str(item) for item in ids}
        if selected <= set(options):
            if kind == Kind.CHOICE:
                return next(iter(selected)), []
            return [option for option in options if option in selected] or None, []
    elif kind == Kind.TEXT_OR_ARTICLE and isinstance(value, dict) and set(value) == {"text"}:
        text = value["text"]
        if valid_text(text, MAX_TEXT):
            return text.strip() or None, []
    elif kind in (Kind.ARTICLE, Kind.ARTICLE_LIST, Kind.TEXT_OR_ARTICLE):
        if kind == Kind.ARTICLE_LIST and not references:
            return None, []
        if references and all(
            item in targets
            and targets[item].id != article.id
            and (kind != Kind.TEXT_OR_ARTICLE or targets[item].category.system_key == "races")
            for item in references
        ):
            return None, [targets[item] for item in references]
        if references:
            raise InvalidGlossaryAttribute("glossary_attribute_invalid_target")
    raise InvalidGlossaryAttribute("glossary_attribute_invalid_value")


def set_article_values(article, validated):
    saved = {
        row.definition_id: row
        for row in attribute_values(article.attribute_values.all())
    }
    changed = False
    for definition, value, targets in validated:
        existing = saved.get(definition.id)
        if value is None and not targets:
            if existing is not None:
                existing.delete()
                changed = True
            continue
        if existing is not None and existing.value == value:
            saved_targets = [ref.target_id for ref in existing.article_references.all()]
            if saved_targets == [target.id for target in targets]:
                continue
        row, _created = GlossaryArticleAttributeValue.objects.update_or_create(
            article=article, definition=definition, defaults={"value": value}
        )
        row.article_references.all().delete()
        GlossaryAttributeArticleReference.objects.bulk_create(
            [
                GlossaryAttributeArticleReference(value=row, target=target, position=position)
                for position, target in enumerate(targets)
            ]
        )
        changed = True
    if changed:
        article.attributes_revision += 1
        article.save(update_fields=["attributes_revision", "updated_at"])
    return changed


def locked_attribute_articles(glossary, public_ids):
    return {
        article.public_id: article
        for article in GlossaryArticle.objects.filter(glossary=glossary, public_id__in=public_ids)
        .select_related("category")
        .order_by("id")
        .select_for_update(of=("self",), no_key=True)
    }
