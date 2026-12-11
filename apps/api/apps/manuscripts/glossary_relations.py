from django.db.models import Q
from django.db.models.functions import Lower

from .models import GlossaryRelation, GlossaryRelationDirection


def relation_directions():
    return GlossaryRelationDirection.objects.select_related(
        "relation", "source__category", "target__category", "custom_type",
    ).order_by("target__category__position", Lower("target__title"), "id")


def relation_count(article):
    return GlossaryRelation.objects.filter(Q(source=article) | Q(target=article)).count()


def relation_type_payload(direction):
    return {
        "key": direction.type_key,
        "name": direction.custom_type.name if direction.custom_type else None,
    }
