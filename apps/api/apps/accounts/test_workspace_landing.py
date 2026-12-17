import pytest
from django.test import Client
from django.utils import timezone

from apps.manuscripts.models import Manuscript, ManuscriptEditorGrant, Workspace

from .models import EditorConnection, EditorInvitation


def create_manuscript(owner, title):
    return Manuscript.objects.create(
        workspace=Workspace.objects.create(owner=owner), kind=Manuscript.KIND_BOOK, title=title
    )


def remember(client, workspace, manuscript):
    return client.post(
        f"/api/auth/workspaces/{workspace}/recent-manuscript/{manuscript.public_id}/"
    )


def profile(client, **fields):
    return client.patch("/api/auth/profile/", fields, content_type="application/json")


def session_user(client):
    return client.get("/api/auth/session/").json()["user"]


@pytest.mark.django_db
def test_manuscript_history_and_preference_are_account_scoped(client, django_user_model):
    reader = django_user_model.objects.create_user(
        username="reader", editor_workspace_enabled_at=timezone.now()
    )
    author = django_user_model.objects.create_user(username="author")
    own = create_manuscript(reader, "Own manuscript")
    foreign = create_manuscript(author, "Shared manuscript")
    connection = EditorConnection.objects.create(
        author=author,
        editor=reader,
        invitation=EditorInvitation.objects.create(author=author, expires_at=timezone.now()),
    )
    grant = ManuscriptEditorGrant.objects.create(manuscript=foreign, editor_connection=connection)
    client.force_login(reader)

    assert session_user(client)["startPage"] == "manuscripts"
    assert session_user(client)["lastOpenedManuscript"] is None
    assert profile(client, startPage="last_manuscript").status_code == 200
    django_user_model.objects.filter(pk=reader.pk).update(
        last_author_manuscript=own.public_id, last_editor_manuscript=foreign.public_id
    )
    assert session_user(client)["lastOpenedManuscript"] == {
        "id": str(own.public_id),
        "accessMode": "owner",
    }
    django_user_model.objects.filter(pk=reader.pk).update(last_author_manuscript=None)
    assert session_user(client)["lastOpenedManuscript"] == {
        "id": str(foreign.public_id),
        "accessMode": "editor",
    }
    assert remember(client, "author", own).status_code == 200
    assert session_user(client)["lastOpenedManuscript"] == {
        "id": str(own.public_id),
        "accessMode": "owner",
    }
    assert remember(client, "editor", foreign).status_code == 200
    assert remember(client, "author", foreign).status_code == 404
    assert remember(client, "editor", own).status_code == 404
    assert profile(client, startPage="unexpected").json()["error"] == "start_page_unsupported"
    assert profile(client, startPage="last_manuscript").status_code == 200

    other_device = Client()
    other_device.force_login(reader)
    user = session_user(other_device)
    assert user["startPage"] == "last_manuscript"
    assert user["lastOpenedManuscripts"] == {
        "author": str(own.public_id),
        "editor": str(foreign.public_id),
    }

    assert user["lastOpenedManuscript"] == {
        "id": str(foreign.public_id),
        "accessMode": "editor",
    }

    grant.revoked_at = timezone.now()
    grant.save(update_fields=["revoked_at"])
    assert session_user(other_device)["lastOpenedManuscript"] is None
    assert session_user(other_device)["lastOpenedManuscripts"]["author"] == str(own.public_id)
    assert remember(other_device, "author", own).status_code == 200
    assert session_user(client)["lastOpenedManuscript"] == {
        "id": str(own.public_id),
        "accessMode": "owner",
    }
    own.delete()
    assert session_user(other_device)["lastOpenedManuscript"] is None
    assert session_user(other_device)["lastOpenedManuscripts"] == {"author": None, "editor": None}
    assert remember(other_device, "editor", foreign).status_code == 404


@pytest.mark.django_db
def test_editor_only_account_can_set_start_page(client, django_user_model):
    editor = django_user_model.objects.create_user(
        username="editor",
        author_workspace_enabled_at=None,
        editor_workspace_enabled_at=timezone.now(),
    )
    author = django_user_model.objects.create_user(username="author")
    manuscript = create_manuscript(author, "Private manuscript")

    assert remember(client, "editor", manuscript).status_code == 401
    client.force_login(editor)
    assert profile(client, startPage="last_manuscript").status_code == 200
    assert remember(client, "author", manuscript).status_code == 403
    assert remember(client, "editor", manuscript).status_code == 404
