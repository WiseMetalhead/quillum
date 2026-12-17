from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST

from apps.manuscripts.models import Manuscript, ManuscriptEditorGrant

from .capabilities import WORKSPACE_AUTHOR, WORKSPACE_EDITOR, workspace_available
from .models import User

RECENT_MANUSCRIPT_FIELDS = {
    WORKSPACE_AUTHOR: "last_author_manuscript",
    WORKSPACE_EDITOR: "last_editor_manuscript",
}


def can_open_manuscript(user, workspace, manuscript_id):
    if not workspace_available(user, workspace):
        return False
    if workspace == WORKSPACE_AUTHOR:
        return Manuscript.objects.filter(
            public_id=manuscript_id, workspace__owner=user
        ).exists()
    return ManuscriptEditorGrant.objects.filter(
        manuscript__public_id=manuscript_id,
        editor_connection__editor=user,
        editor_connection__disconnected_at__isnull=True,
        revoked_at__isnull=True,
    ).exists()


def last_opened_manuscripts(user):
    result = dict.fromkeys(RECENT_MANUSCRIPT_FIELDS)
    if user.start_page != User.START_PAGE_LAST_MANUSCRIPT:
        return result
    for workspace, field in RECENT_MANUSCRIPT_FIELDS.items():
        manuscript_id = getattr(user, field)
        if manuscript_id and can_open_manuscript(user, workspace, manuscript_id):
            result[workspace] = str(manuscript_id)
    return result


def last_opened_manuscript(user, legacy):
    if user.start_page != User.START_PAGE_LAST_MANUSCRIPT:
        return None

    manuscript_id = user.last_opened_manuscript
    for workspace, mode in ((WORKSPACE_AUTHOR, "owner"), (WORKSPACE_EDITOR, "editor")):
        if manuscript_id:
            if can_open_manuscript(user, workspace, manuscript_id):
                return {"id": str(manuscript_id), "accessMode": mode}
        elif legacy[workspace]:
            return {"id": legacy[workspace], "accessMode": mode}
    return None


@never_cache
@require_POST
def remember_opened_manuscript(request, workspace, manuscript_id):
    user = request.user
    if not user.is_authenticated:
        return JsonResponse({"error": "authentication_required"}, status=401)
    if not workspace_available(user, workspace):
        return JsonResponse({"error": "workspace_unavailable"}, status=403)
    if not can_open_manuscript(user, workspace, manuscript_id):
        return JsonResponse({"error": "manuscript_not_found"}, status=404)

    updates = {
        RECENT_MANUSCRIPT_FIELDS[workspace]: manuscript_id,
        "last_opened_manuscript": manuscript_id,
    }
    User.objects.filter(pk=user.pk).exclude(**updates).update(**updates)
    return JsonResponse({"ok": True})
