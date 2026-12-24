from unittest.mock import patch

import pytest

from .glossary_matching import find_mentions
from .glossary_scans import process_next
from .models import (
    Document,
    DocumentGlossaryAssociation,
    DocumentGlossaryScan,
    Series,
    SeriesMembership,
)
from .test_glossary import create_article, create_book, create_oneshot, glossary_context


def prose(*paragraphs):
    return {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "content": [{"type": "text", "text": text} for text in nodes],
            }
            for nodes in paragraphs
        ],
    }


def test_matches_chosen_language_and_word_boundaries():
    names = [(1, "Лу"), (2, "Лу"), (3, "Северная башня"), (4, "Вежа Вятроў")]
    document = prose(
        ("Луна, Лу и Лу. Подошли к Северной башне.",),
        ("Хтось падышоў да Вежы Вятроў.",),
    )
    russian = {row["articleId"]: row for row in find_mentions(document, names, "ru")}
    assert set(russian) == {1, 2, 3}
    assert russian[1]["count"] == 2
    assert russian[1]["requiresReview"] and russian[2]["requiresReview"]
    assert russian[3]["examples"][0]["mention"] == "Северной башне"
    belarusian = {row["articleId"]: row for row in find_mentions(document, names, "be")}
    assert set(belarusian) == {1, 2, 4}
    assert belarusian[4]["examples"][0]["mention"] == "Вежы Вятроў"
    assert {row["articleId"] for row in find_mentions(document, names, "")} == {1, 2}


def test_phrase_matches_across_formatting_and_stops_at_paragraphs():
    assert not find_mentions(prose(("Северная",), ("башня",)), [(1, "Северная башня")], "")
    document = prose(("Север", "ная ", "башня"))
    document["content"][0]["content"][1]["marks"] = [{"type": "bold"}]
    result = find_mentions(document, [(1, "Северная башня")], "")
    assert result[0]["examples"][0]["mention"] == "Северная башня"


@pytest.mark.django_db
def test_scan_is_owner_scoped_and_preserves_dismissals(client, django_user_model):
    owner = django_user_model.objects.create_user(username="glossary-scan-owner")
    stranger = django_user_model.objects.create_user(username="glossary-scan-stranger")
    client.force_login(owner)
    manuscript_id = create_oneshot(client)["id"]
    document = Document.objects.get(manuscript__public_id=manuscript_id)
    Document.objects.filter(pk=document.pk).update(content=prose(("Северная башня стоит здесь.",)))
    category = glossary_context(client, manuscript_id)["categories"][0]
    article = create_article(
        client, manuscript_id, category["id"], "Северная башня",
    ).json()["article"]
    path = f"/api/manuscripts/{manuscript_id}/glossary/document-scan/"

    conflict = client.post(path, {"expectedGeneration": 999}, content_type="application/json")
    assert conflict.status_code == 409
    for _ in range(2):
        response = client.post(path, {"expectedGeneration": 0}, content_type="application/json")
        assert response.status_code == 202
    assert DocumentGlossaryScan.objects.count() == 1
    assert process_next()
    result = client.get(path).json()
    assert result["status"] == "ready"
    assert result["matches"][0]["articleId"] == article["id"]
    assert not DocumentGlossaryAssociation.objects.exists()

    response = client.patch(
        path, {"articleId": article["id"], "hidden": True}, content_type="application/json",
    )
    assert response.json()["hiddenArticleIds"] == [article["id"]]
    Document.objects.filter(pk=document.pk).update(
        content=prose(("Северная башня. И снова Северная башня.",)), save_generation=1,
    )
    assert client.get(path).json()["stale"]
    updated = client.post(path, {"expectedGeneration": 1}, content_type="application/json")
    assert updated.status_code == 202
    assert process_next()
    assert not client.get(path).json()["matches"]
    response = client.patch(
        path, {"articleId": article["id"], "hidden": False}, content_type="application/json",
    )
    assert response.json()["matches"][0]["count"] == 2
    client.force_login(stranger)
    assert client.get(path).status_code == 404


@pytest.mark.django_db
def test_backfill_runs_only_after_operator_request_and_is_resumable(
    client, django_user_model, monkeypatch,
):
    monkeypatch.setenv("QUILLUM_REGIONAL_FEATURES_ENABLED", "false")
    owner = django_user_model.objects.create_user(username="glossary-backfill-owner")
    operator = django_user_model.objects.create_superuser(username="glossary-backfill-admin")
    client.force_login(owner)
    manuscript_id = create_oneshot(client)["id"]
    document = Document.objects.get(manuscript__public_id=manuscript_id)
    Document.objects.filter(pk=document.pk).update(content=prose(("Северная башня.",)))
    category = glossary_context(client, manuscript_id)["categories"][0]
    create_article(client, manuscript_id, category["id"], "Северная башня")

    path = "/api/admin/maintenance/glossary/scan/"
    assert not process_next()
    assert client.post(path).status_code == 403
    client.force_login(operator)
    with patch("apps.manuscripts.glossary_scans.wake_worker"):
        assert client.post(path).status_code == 202
        assert client.post(path).status_code == 409
    assert process_next()
    assert not process_next()
    result = client.get("/api/admin/maintenance/").json()
    assert result["glossaryBackfill"] == {
        "running": False, "processed": 1, "skipped": 0, "failed": 0,
    }
    assert client.post(path).status_code == 409


@pytest.mark.django_db
def test_backfill_only_uses_the_active_series_glossary(client, django_user_model):
    owner = django_user_model.objects.create_user(username="glossary-series-scan-owner")
    operator = django_user_model.objects.create_superuser(username="glossary-series-scan-admin")
    client.force_login(owner)
    manuscript_id = create_book(client)["id"]
    document = Document.objects.filter(manuscript__public_id=manuscript_id).first()
    assert document and document.item_id
    document.content = prose(("Северная башня. Город под горой.",))
    document.save(update_fields=["content"])
    own_category = glossary_context(client, manuscript_id)["categories"][0]
    own = create_article(
        client, manuscript_id, own_category["id"], "Северная башня",
    ).json()["article"]

    series = Series.objects.create(workspace=document.manuscript.workspace, title="Series")
    membership = SeriesMembership.objects.create(series=series, manuscript=document.manuscript)
    shared_category = glossary_context(client, manuscript_id)["categories"][0]
    article = create_article(
        client, manuscript_id, shared_category["id"], "Город под горой",
    ).json()["article"]
    client.force_login(operator)
    with patch("apps.manuscripts.glossary_scans.wake_worker"):
        assert client.post("/api/admin/maintenance/glossary/scan/").status_code == 202
    for _ in range(10):
        if not process_next():
            break
    else:
        raise AssertionError("This test backfill did not complete")

    client.force_login(owner)
    path = f"/api/manuscripts/{manuscript_id}/glossary/document-scan/"
    params = {"documentItemId": str(document.item.public_id)}
    result = client.get(path, params).json()
    assert [match["articleId"] for match in result["matches"]] == [article["id"]]
    membership.delete()
    assert client.get(path, params).json()["matches"] == []
    client.post(path, {**params, "expectedGeneration": 0}, content_type="application/json")
    assert process_next()
    result = client.get(path, params).json()
    assert [match["articleId"] for match in result["matches"]] == [own["id"]]
