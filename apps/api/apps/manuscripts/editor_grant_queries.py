from django.db.models import Count, F, OuterRef, Subquery
from django.db.models.functions import Coalesce

from .models import ManuscriptEditorGrant


def active_editor_grants():
    return ManuscriptEditorGrant.objects.filter(
        revoked_at__isnull=True,
        editor_connection__disconnected_at__isnull=True,
        editor_connection__editor__editor_workspace_enabled_at__isnull=False,
        editor_connection__author_id=F("manuscript__workspace__owner_id"),
    )


def editor_grant_count_for(manuscript_id_field="pk"):
    totals = (
        active_editor_grants()
        .filter(manuscript_id=OuterRef(manuscript_id_field))
        .order_by()
        .values("manuscript_id")
        .annotate(total=Count("pk"))
        .values("total")
    )
    return Coalesce(Subquery(totals), 0)
