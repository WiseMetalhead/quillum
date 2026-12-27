from datetime import timedelta
from unittest.mock import patch

import pytest
from django.utils import timezone

from apps.adminpanel.runtime_settings import GLOSSARY_AUTO_SCAN_ENABLED, GLOSSARY_AUTO_SCAN_INTERVAL

from .document_schema import validate_document_content
from .glossary_matching import (
    ArticleNames,
    find_mentions,
    manual_mention_ranges,
    merge_mention_ranges,
)
from .glossary_scans import backfill_status, process_next, schedule_backfill
from .models import (
    Document,
    DocumentGlossaryAssociation,
    DocumentGlossaryDismissal,
    DocumentGlossaryScan,
    GlossaryMentionBackfill,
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
    names = [
        ArticleNames(1, "Лу"), ArticleNames(2, "Лу"),
        ArticleNames(3, "Северная башня"), ArticleNames(4, "Вежа Вятроў"),
    ]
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
    names = [ArticleNames(1, "Северная башня")]
    assert not find_mentions(prose(("Северная",), ("башня",)), names, "")
    document = prose(("Север", "ная ", "башня"))
    document["content"][0]["content"][1]["marks"] = [{"type": "bold"}]
    result = find_mentions(document, names, "")
    assert result[0]["examples"][0]["mention"] == "Северная башня"


def test_highlight_ranges_include_all_occurrences_in_editor_coordinates():
    document = prose(("🧭 Луна Л", "у"), ("Лу и Лу",))
    first, second = document["content"]
    first["content"][1]["marks"] = [{"type": "bold"}]
    first["content"] += [{"type": "hardBreak"}, {"type": "text", "text": "Лу"}]
    document["content"] = [first, {"type": "sceneBreak"}, second]
    result = find_mentions(document, [ArticleNames(1, "Лу"), ArticleNames(2, "Лу")], "ru")
    for row in result:
        assert row["requiresReview"]
        assert row["count"] == 4
        assert row["ranges"] == [(0, 8, 10), (0, 11, 13), (2, 0, 2), (2, 5, 7)]


def test_short_character_names_are_reviewable_and_defer_to_complete_names():
    names = [
        ArticleNames(1, "Лу Гуйфей", is_character=True),
        ArticleNames(2, "Тай Хэ", is_character=True),
        ArticleNames(3, "Аарон Блэквелл", is_character=True),
        ArticleNames(4, "Лу Ван", is_character=True),
        ArticleNames(5, "Северная башня"),
        ArticleNames(6, "Джон Смит", ("Первый Страж",), is_character=True),
    ]
    document = prose(
        ("🧭 Л", "у и Тай. Аарон ушёл.",),
        ("Лу Ван вернулся. Луны, тай, Северная, Первый.",),
    )
    result = {row["articleId"]: row for row in find_mentions(document, names, "ru")}
    assert set(result) == {1, 2, 3, 4}
    for article_id, short_name in ((1, "Лу"), (2, "Тай"), (3, "Аарон")):
        assert result[article_id]["requiresReview"]
        assert result[article_id]["count"] == 1
        assert result[article_id]["examples"][0]["mention"] == short_name
    assert result[1]["ranges"] == [(0, 3, 5)]
    assert result[4]["count"] == 2
    assert not result[4]["requiresReview"]
    assert [example["mention"] for example in result[4]["examples"]] == ["Лу Ван"]
    assert find_mentions(document, names, "ru", only_article_id=1) == [result[1]]


def test_manual_mention_ranges_merge_formatting_and_overlap():
    mention_id = "123e4567-e89b-12d3-a456-426614174001"
    mark = {"type": "glossaryMention", "attrs": {"mentionId": mention_id}}
    document = prose(("🧭 ", "the ", "guide"), ("A traveler",))
    nodes = document["content"][0]["content"]
    nodes[1]["marks"] = [mark]
    nodes[2]["marks"] = [{"type": "bold"}, mark]
    nodes.extend([{"type": "hardBreak"}, {"type": "text", "text": "friend", "marks": [mark]}])
    assert validate_document_content(document) == document
    manual = manual_mention_ranges(document, mention_id)
    assert merge_mention_ranges([*manual, (0, 7, 12)]) == [(0, 3, 12), (0, 13, 19)]
    assert manual_mention_ranges(document, "123e4567-e89b-12d3-a456-426614174099") == []


@pytest.mark.django_db
def test_manual_mentions_are_linked_idempotently_and_unlink_invalidates_old_ranges(
    client, django_user_model,
):
    owner = django_user_model.objects.create_user(username="glossary-manual-mention-owner")
    client.force_login(owner)
    manuscript_id = create_oneshot(client)["id"]
    category = glossary_context(client, manuscript_id)["categories"][0]
    article = create_article(client, manuscript_id, category["id"], "Aelar").json()["article"]
    base = f"/api/manuscripts/{manuscript_id}"
    associations = f"{base}/glossary/associations/"
    association = {"articleId": article["id"]}
    manual = {**association, "manualMention": True}
    response = client.post(associations, manual, content_type="application/json")
    assert response.status_code == 201
    mention_id = response.json()["mentionId"]
    retry = client.post(associations, manual, content_type="application/json")
    assert retry.json() == response.json()
    assert client.get(associations).json() == {"articleIds": [article["id"]]}

    content = prose(("the guide", " and Aelar"))
    content["content"][0]["content"][0]["marks"] = [
        {"type": "glossaryMention", "attrs": {"mentionId": mention_id}},
    ]
    save = client.put(
        f"/api/manuscripts/oneshots/{manuscript_id}/document/",
        {
            "content": content,
            "expectedGeneration": 0,
            "schemaVersion": Document.CURRENT_SCHEMA_VERSION,
        },
        content_type="application/json",
    )
    assert save.status_code == 200
    params = {**association, "expectedGeneration": 1, "source": "linked"}
    highlight = f"{base}/glossary/document-scan/"
    assert client.get(highlight, params).json() == {"ranges": [[0, 0, 9], [0, 14, 19]]}

    content["content"][0]["content"].insert(0, {"type": "text", "text": "Our "})
    moved = client.put(
        f"/api/manuscripts/oneshots/{manuscript_id}/document/",
        {
            "content": content,
            "expectedGeneration": 1,
            "schemaVersion": Document.CURRENT_SCHEMA_VERSION,
        },
        content_type="application/json",
    )
    assert moved.status_code == 200
    params["expectedGeneration"] = 2
    assert client.get(highlight, params).json() == {"ranges": [[0, 4, 13], [0, 18, 23]]}

    unlinked = client.delete(associations, association, content_type="application/json")
    assert unlinked.status_code == 200
    assert client.get(highlight, params).status_code == 404
    assert client.post(
        associations, association, content_type="application/json",
    ).json() == {"linked": True}
    relink = client.post(associations, manual, content_type="application/json")
    assert relink.json()["mentionId"] != mention_id
    assert client.get(highlight, params).json() == {"ranges": [[0, 18, 23]]}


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

    invalid_article = {"articleId": "invalid"}
    for response in (
        client.get(path, {**invalid_article, "expectedGeneration": 0}),
        client.patch(path, {**invalid_article, "hidden": True}, content_type="application/json"),
    ):
        assert response.status_code == 400
        assert response.json()["error"] == "glossary_article_id_invalid"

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

    highlight = {"articleId": article["id"], "expectedGeneration": 0}
    assert client.get(path, highlight).json() == {"ranges": [[0, 0, 14]]}
    DocumentGlossaryScan.objects.update(result_matcher_version=0)
    assert client.get(path).json()["stale"]
    assert client.get(path, highlight).status_code == 409
    assert client.post(
        path, {"expectedGeneration": 0}, content_type="application/json",
    ).status_code == 202
    assert process_next()
    assert not client.get(path).json()["stale"]
    assert client.get(path, highlight).json() == {"ranges": [[0, 0, 14]]}

    DocumentGlossaryScan.objects.get().mentions.update(ranges=None)
    assert client.get(path, highlight).json()["error"] == "glossary_highlight_refresh_required"
    assert client.post(
        path, {"expectedGeneration": 0}, content_type="application/json",
    ).status_code == 202
    assert process_next()
    assert client.get(path, highlight).json() == {"ranges": [[0, 0, 14]]}

    response = client.patch(
        path, {"articleId": article["id"], "hidden": True}, content_type="application/json",
    )
    assert response.json()["hiddenArticleIds"] == [article["id"]]
    assert client.get(path, highlight).status_code == 404
    Document.objects.filter(pk=document.pk).update(
        content=prose(("Северная башня. И снова Северная башня.",)), save_generation=1,
    )
    assert client.get(path).json()["stale"]
    assert client.get(path, highlight).status_code == 409
    updated = client.post(path, {"expectedGeneration": 1}, content_type="application/json")
    assert updated.status_code == 202
    assert process_next()
    assert not client.get(path).json()["matches"]
    response = client.patch(
        path, {"articleId": article["id"], "hidden": False}, content_type="application/json",
    )
    assert response.json()["matches"][0]["count"] == 2
    highlight["expectedGeneration"] = 1
    assert client.get(path, highlight).json() == {"ranges": [[0, 0, 14], [0, 24, 38]]}
    client.force_login(stranger)
    assert client.get(path).status_code == 404
    assert client.get(path, highlight).status_code == 404


@pytest.mark.django_db
def test_linked_highlight_uses_current_text_without_a_scan(client, django_user_model):
    owner = django_user_model.objects.create_user(username="glossary-linked-highlight-owner")
    client.force_login(owner)
    manuscript_id = create_oneshot(client)["id"]
    document = Document.objects.get(manuscript__public_id=manuscript_id)
    document.manuscript.language = "ru"
    document.manuscript.save(update_fields=["language"])
    Document.objects.filter(pk=document.pk).update(
        content=prose(("🧭 Луна и Лу. Лу Ван.",), ("К Северной звезде.",)),
    )
    category = next(
        category for category in glossary_context(client, manuscript_id)["categories"]
        if category["systemKey"] == "characters"
    )
    article = create_article(client, manuscript_id, category["id"], "Лу Гуйфей").json()["article"]
    create_article(client, manuscript_id, category["id"], "Лу Ван")
    glossary_path = f"/api/manuscripts/{manuscript_id}/glossary"
    alias = client.post(
        f"{glossary_path}/articles/{article['id']}/aliases/",
        {"name": "Северная звезда"},
        content_type="application/json",
    )
    assert alias.status_code == 201
    path = f"{glossary_path}/document-scan/"
    params = {"articleId": article["id"], "expectedGeneration": 0, "source": "linked"}
    assert client.get(path, params).status_code == 404
    association = {"articleId": article["id"]}
    assert client.post(
        f"{glossary_path}/associations/", association, content_type="application/json",
    ).status_code == 201
    assert client.patch(
        path, {**association, "hidden": True}, content_type="application/json",
    ).status_code == 200
    assert client.get(path, params).json() == {"ranges": [[0, 10, 12], [1, 2, 17]]}
    assert not DocumentGlossaryScan.objects.exists()

    Document.objects.filter(pk=document.pk).update(
        content=prose(("Взошла Луна.",)), save_generation=1,
    )
    changed = client.get(path, params)
    assert changed.status_code == 409
    assert changed.json()["error"] == "glossary_highlight_document_changed"
    assert client.get(path, {**params, "expectedGeneration": 1}).json() == {"ranges": []}
    stranger = django_user_model.objects.create_user(username="glossary-linked-highlight-stranger")
    client.force_login(stranger)
    assert client.get(path, {**params, "expectedGeneration": 1}).status_code == 404


@pytest.mark.django_db
def test_backfill_can_be_restarted_after_success_and_skips_current_documents(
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
        assert client.post(path, {}, content_type="application/json").status_code == 202
        assert client.post(path, {}, content_type="application/json").status_code == 409
    assert process_next()
    assert not process_next()
    result = client.get("/api/admin/maintenance/").json()["glossaryBackfill"]
    assert result["running"] is False and result["processed"] == 1
    assert result["skipped"] == result["failed"] == 0
    assert result["source"] == "manual" and result["allUsers"]
    assert result["requestedAt"] and result["finishedAt"]
    with patch("apps.manuscripts.glossary_scans.wake_worker"):
        assert client.post(path, {}, content_type="application/json").status_code == 202
    assert not process_next()
    assert backfill_status()["processed"] == 0
    DocumentGlossaryScan.objects.update(result_matcher_version=0)
    with patch("apps.manuscripts.glossary_scans.wake_worker"):
        assert client.post(path, {}, content_type="application/json").status_code == 202
    assert process_next()
    assert not process_next()
    assert backfill_status()["processed"] == 1


@pytest.mark.django_db
def test_backfill_scopes_by_owner_and_preserves_associations_and_dismissals(
    client, django_user_model,
):
    authors = [
        django_user_model.objects.create_user(username=f"glossary-backfill-author-{index}")
        for index in range(2)
    ]
    documents = []
    for author in authors:
        client.force_login(author)
        manuscript_id = create_oneshot(client)["id"]
        document = Document.objects.get(manuscript__public_id=manuscript_id)
        documents.append(document)
        Document.objects.filter(pk=document.pk).update(content=prose(("Северная башня.",)))
        category = glossary_context(client, manuscript_id)["categories"][0]
        article = create_article(client, manuscript_id, category["id"], "Северная башня")
        article_id = article.json()["article"]["id"]
        base = f"/api/manuscripts/{manuscript_id}/glossary/"
        assert client.post(
            base + "associations/", {"articleId": article_id}, content_type="application/json",
        ).status_code == 201
        assert client.patch(
            base + "document-scan/", {"articleId": article_id, "hidden": True},
            content_type="application/json",
        ).status_code == 200

    operator = django_user_model.objects.create_superuser(username="glossary-scope-operator")
    client.force_login(operator)
    path = "/api/admin/maintenance/glossary/scan/"
    users = client.get(
        "/api/admin/maintenance/glossary/users/", {"search": "author-1"},
    ).json()
    assert users == {
        "items": [{"id": authors[1].pk, "username": authors[1].username}],
        "hasMore": False,
    }
    for bad_id in (True, "1", 0, operator.pk + 100):
        response = client.post(path, {"userId": bad_id}, content_type="application/json")
        assert response.status_code == 400
        assert response.json()["error"] == "glossary_backfill_user_invalid"
    with patch("apps.manuscripts.glossary_scans.wake_worker"):
        response = client.post(path, {"userId": authors[0].pk}, content_type="application/json")
        assert response.status_code == 202
        run = response.json()["glossaryBackfill"]
        assert not run["allUsers"] and run["targetUser"]["username"] == authors[0].username
        assert process_next()
        assert not process_next()
        assert list(DocumentGlossaryScan.objects.values_list("document_id", flat=True)) == [
            documents[0].pk,
        ]

        Document.objects.filter(pk=documents[0].pk).update(content=prose(()), save_generation=1)
        assert client.post(path, {}, content_type="application/json").status_code == 202
        assert process_next()
        assert process_next()
        assert not process_next()

    scan = DocumentGlossaryScan.objects.get(document=documents[0])
    assert scan.result_generation == 1
    assert not scan.mentions.exists()
    assert DocumentGlossaryAssociation.objects.count() == 2
    assert DocumentGlossaryDismissal.objects.count() == 2


@pytest.mark.django_db
def test_scheduled_backfill_respects_interval_settings_and_active_run(
    client, django_user_model, monkeypatch,
):
    monkeypatch.delenv("QUILLUM_GLOSSARY_AUTO_SCAN_ENABLED", raising=False)
    monkeypatch.delenv("QUILLUM_GLOSSARY_AUTO_SCAN_INTERVAL_MINUTES", raising=False)
    operator = django_user_model.objects.create_superuser(username="glossary-schedule-operator")
    client.force_login(operator)
    now = timezone.now()
    run = GlossaryMentionBackfill.objects.get(pk=1)
    run.schedule_anchor_at = now - timedelta(minutes=59)
    run.save(update_fields=["schedule_anchor_at"])
    settings_path = "/api/admin/settings/"
    with patch("apps.manuscripts.glossary_scans.timezone.now", return_value=now), patch(
        "apps.manuscripts.glossary_scans.wake_worker",
    ):
        assert not schedule_backfill()
        response = client.patch(
            settings_path, {"values": {GLOSSARY_AUTO_SCAN_INTERVAL: 30}},
            content_type="application/json",
        )
        assert response.status_code == 200
        assert schedule_backfill()
        assert not schedule_backfill()
        response = client.post(
            "/api/admin/maintenance/glossary/scan/", {}, content_type="application/json",
        )
        assert response.status_code == 409
        status = backfill_status()
        assert status["allUsers"] and status["source"] == "scheduled"
        assert status["requestedAt"] == now
        assert not process_next()
        assert not schedule_backfill()
        response = client.patch(
            settings_path, {"values": {GLOSSARY_AUTO_SCAN_ENABLED: False}},
            content_type="application/json",
        )
        assert response.status_code == 200
    with patch(
        "apps.manuscripts.glossary_scans.timezone.now", return_value=now + timedelta(hours=2),
    ):
        assert not schedule_backfill()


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
        response = client.post(
            "/api/admin/maintenance/glossary/scan/", {}, content_type="application/json",
        )
        assert response.status_code == 202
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
