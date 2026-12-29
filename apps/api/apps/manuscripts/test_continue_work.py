import pytest
from django.test import override_settings

from .models import Document, ManuscriptEditorGrant
from .services import create_book, create_oneshot, create_series
from .test_editor_grants import connect, create_editor

CONTINUE_WORK_URL = "/api/manuscripts/continue-work/"


def save_text(client, path, text, generation=0):
    response = client.put(
        path,
        data={
            "expectedGeneration": generation,
            "schemaVersion": Document.CURRENT_SCHEMA_VERSION,
            "content": {
                "type": "doc",
                "content": [{"type": "paragraph", "content": [{"type": "text", "text": text}]}],
            },
        },
        content_type="application/json",
    )
    assert response.status_code == 200


@pytest.mark.django_db
@override_settings(QUILLUM_COLLABORATION_MODE="disabled")
def test_continue_work_tracks_owner_saves_and_ignores_opens_and_noops(client, django_user_model):
    owner = django_user_model.objects.create_user(username="continue-owner")
    other_owner = django_user_model.objects.create_user(username="continue-other")
    assert client.get(CONTINUE_WORK_URL).status_code == 401
    client.force_login(owner)

    first = create_oneshot(user=owner, title="First", synopsis="", cover=None)
    second = create_oneshot(user=owner, title="Second", synopsis="", cover=None)
    first_path = f"/api/manuscripts/oneshots/{first.public_id}/document/"
    second_path = f"/api/manuscripts/oneshots/{second.public_id}/document/"
    assert client.get(CONTINUE_WORK_URL).json() == {"work": None}
    save_text(client, first_path, "Written by the author")
    assert client.get(second_path).status_code == 200

    response = client.get(CONTINUE_WORK_URL)
    saved = response.json()["work"]
    assert "no-store" in response["Cache-Control"]
    assert saved["manuscriptId"] == str(first.public_id)
    assert saved["itemId"] is None
    assert saved["savedAt"] == first.documents.get().last_author_saved_at.isoformat()

    save_text(client, second_path, "A more recent edit")
    save_text(client, first_path, "Written by the author", generation=1)
    assert client.get(CONTINUE_WORK_URL).json()["work"]["manuscriptId"] == str(second.public_id)
    assert first.documents.get().last_author_saved_at.isoformat() == saved["savedAt"]

    client.force_login(other_owner)
    assert client.get(CONTINUE_WORK_URL).json() == {"work": None}


@pytest.mark.django_db
@override_settings(QUILLUM_COLLABORATION_MODE="disabled")
def test_continue_work_opens_the_saved_book_item_and_excludes_drawer_and_trash(
    client,
    django_user_model,
):
    owner = django_user_model.objects.create_user(username="continue-series-owner")
    client.force_login(owner)
    series = create_series(user=owner, title="Series", synopsis="", cover=None)
    book = create_book(user=owner, title="Book", synopsis="", template="chapters", cover=None)
    document = book.documents.get()
    item_id = document.item.public_id
    response = client.put(
        f"/api/manuscripts/books/{book.public_id}/series-membership/",
        data={"seriesId": str(series.public_id), "seriesPosition": 1},
        content_type="application/json",
    )
    assert response.status_code == 200

    save_text(
        client,
        f"/api/manuscripts/books/{book.public_id}/documents/{item_id}/",
        "Chapter edit",
    )
    work = client.get(CONTINUE_WORK_URL).json()["work"]
    assert work["manuscriptId"] == str(book.public_id)
    assert work["itemId"] == str(item_id)

    drawer_path = f"/api/manuscripts/drawer/series/{series.public_id}/"
    assert client.put(drawer_path).status_code == 200
    assert client.get(CONTINUE_WORK_URL).json() == {"work": None}
    assert client.delete(drawer_path).status_code == 200
    assert client.get(CONTINUE_WORK_URL).json()["work"] == work
    book.refresh_from_db()
    response = client.patch(
        f"/api/manuscripts/book-items/{item_id}/",
        data={"action": "trash", "expectedStructureGeneration": book.structure_generation},
        content_type="application/json",
    )
    assert response.status_code == 200
    assert client.get(CONTINUE_WORK_URL).json() == {"work": None}


@pytest.mark.django_db
@override_settings(QUILLUM_COLLABORATION_MODE="disabled")
def test_registered_editor_save_does_not_change_continue_work(client, django_user_model):
    owner = django_user_model.objects.create_user(username="continue-grant-owner")
    editor = create_editor(django_user_model, "continue-granted-editor")
    manuscript = create_oneshot(user=owner, title="Shared", synopsis="", cover=None)
    ManuscriptEditorGrant.objects.create(
        manuscript=manuscript,
        editor_connection=connect(owner, editor),
    )
    client.force_login(editor)
    save_text(
        client,
        f"/api/editor/manuscripts/{manuscript.public_id}/document/",
        "An editor's change",
    )

    client.force_login(owner)
    assert client.get(CONTINUE_WORK_URL).json() == {"work": None}
