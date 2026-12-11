import json
import posixpath
import zipfile
from urllib.parse import quote

import pytest

from apps.accounts.account_exports import build_account_export
from apps.accounts.models import AccountExport
from apps.accounts.services import delete_account_data
from apps.audit.models import AuditEvent

from .models import GlossaryRelation, GlossaryRelationDirection, GlossaryRelationType
from .test_glossary import (
    create_article,
    create_book,
    create_oneshot,
    export_archive,
    glossary_context,
)

pytestmark = pytest.mark.django_db


def article_path(manuscript_id, article):
    return f"/api/manuscripts/{manuscript_id}/glossary/articles/{article['id']}/"


def categories(client, manuscript):
    return {
        item["systemKey"]: item["id"]
        for item in glossary_context(client, manuscript)["categories"]
    }


def save_relation(client, path, target, key, **fields):
    relation_type = {"key": key} if isinstance(key, str) else key
    return client.post(
        f"{path}relations/",
        {"targetId": target["id"], "type": relation_type, **fields},
        content_type="application/json",
    )


def relation_list(client, article_url):
    response = client.get(f"{article_url}relations/")
    assert response.status_code == 200
    return response.json()["items"]


@pytest.fixture
def entries(client, django_user_model):
    owner = django_user_model.objects.create_user(username="relation-owner", language="ru")
    client.force_login(owner)
    manuscript = create_oneshot(client)["id"]
    groups = categories(client, manuscript)
    first = create_article(client, manuscript, groups["characters"], "Adam").json()["article"]
    second = create_article(client, manuscript, groups["characters"], "Robert").json()["article"]
    place = create_article(client, manuscript, groups["places"], "Санкт").json()["article"]
    return owner, manuscript, groups, first, second, place


def test_one_way_and_independent_directions(client, entries):
    _owner, manuscript, _groups, first, second, place = entries
    first_url = article_path(manuscript, first)
    second_url = article_path(manuscript, second)
    place_url = article_path(manuscript, place)
    response = save_relation(client, first_url, place, "home")
    assert response.status_code == 201
    assert relation_list(client, place_url) == []
    assert client.get(f"{place_url}relations/?countOnly=1").json() == {"count": 1}

    response = save_relation(
        client, first_url, second, "friend", reverseType={"key": "enemy"},
        description="Trusts Robert", color="#aabbcc",
        independent={"description": "Lies to Adam", "color": "#113355"},
    )
    assert response.status_code == 201
    forward = response.json()["item"]
    reverse, = relation_list(client, second_url)
    assert forward["id"] != reverse["id"]
    assert forward["reverseType"] is None
    assert forward["description"] == "Trusts Robert"
    assert reverse["type"]["key"] == "enemy"
    assert reverse["description"] == "Lies to Adam"
    assert reverse["color"] == "#113355"
    assert client.delete(
        f"{second_url}relations/{reverse['id']}/", {"revision": 0}, content_type="application/json",
    ).status_code == 200
    assert forward["id"] in {row["id"] for row in relation_list(client, first_url)}
    audit = AuditEvent.objects.get(
        event="manuscript.glossary_relations_updated",
        payload__relationIds__contains=[forward["id"]],
    )
    assert "Trusts Robert" not in str(audit.payload)


@pytest.mark.parametrize(("forward_key", "back_key"), [
    ("mentor_of", "student_of"),
    ("sibling_of", "sibling_of"),
])
def test_shared_relation_edits_and_deletes_from_either_side(client, entries, forward_key, back_key):
    _owner, manuscript, _groups, first, second, _place = entries
    first_url = article_path(manuscript, first)
    second_url = article_path(manuscript, second)
    response = save_relation(client, first_url, second, forward_key, reverseType={"key": back_key})
    assert response.status_code == 201
    forward = response.json()["item"]
    reverse, = relation_list(client, second_url)
    assert forward["id"] == reverse["id"]
    assert reverse["type"]["key"] == back_key
    assert reverse["reverseType"]["key"] == forward_key

    reverse_path = f"{second_url}relations/{reverse['id']}/"
    edited = client.patch(reverse_path, {
        "revision": 0, "type": {"key": back_key}, "reverseType": {"key": forward_key},
        "description": "Shared note",
    }, content_type="application/json")
    assert edited.status_code == 200
    updated, = relation_list(client, first_url)
    assert updated["description"] == "Shared note"
    assert updated["revision"] == 1
    assert client.delete(
        reverse_path, {"revision": 0}, content_type="application/json",
    ).json()["error"] == "glossary_relation_conflict"
    deleted = client.delete(reverse_path, {"revision": 1}, content_type="application/json")
    assert deleted.status_code == 200
    assert relation_list(client, first_url) == []
    assert relation_list(client, second_url) == []


@pytest.mark.parametrize("from_reverse", [False, True])
def test_retargeting_a_shared_relation_moves_both_directions(client, entries, from_reverse):
    _owner, manuscript, groups, first, second, _place = entries
    replacement = create_article(
        client, manuscript, groups["characters"], "Morgan",
    ).json()["article"]
    first_url = article_path(manuscript, first)
    created = save_relation(
        client, first_url, second, "mentor_of", reverseType={"key": "student_of"},
        description="Shared note", color="#dc2626", reverseColor="#2563eb",
    ).json()["item"]
    source, former = (second, first) if from_reverse else (first, second)
    source_url = article_path(manuscript, source)
    former_url = article_path(manuscript, former)
    replacement_url = article_path(manuscript, replacement)
    previous, = relation_list(client, source_url)
    response = client.patch(
        f"{source_url}relations/{created['id']}/",
        {
            "targetId": replacement["id"],
            "revision": previous["revision"],
            "type": {"key": previous["type"]["key"]},
            "reverseType": {"key": previous["reverseType"]["key"]},
            "description": previous["description"],
            "color": previous["color"],
            "reverseColor": previous["reverseColor"],
        },
        content_type="application/json",
    )
    assert response.status_code == 200
    updated = response.json()["item"]
    assert updated["id"] == created["id"]
    assert updated["target"]["id"] == replacement["id"]
    assert updated["color"] == previous["color"]
    assert updated["reverseColor"] == previous["reverseColor"]
    assert updated["description"] == "Shared note"
    assert updated["revision"] == 1
    assert relation_list(client, former_url) == []
    assert client.get(f"{former_url}relations/?countOnly=1").json() == {"count": 0}
    inverse, = relation_list(client, replacement_url)
    assert inverse["id"] == updated["id"]
    assert inverse["target"]["id"] == source["id"]
    assert inverse["type"] == previous["reverseType"]

    assert client.delete(f"{former_url}?confirmRelationCount=0").status_code == 200
    assert relation_list(client, source_url) == [updated]


def test_retargeting_revalidates_types_scope_and_duplicates(client, entries):
    _owner, manuscript, groups, first, second, place = entries
    first_url = article_path(manuscript, first)
    entered = save_relation(
        client, first_url, second, "friend", description="Keeps the original link",
    ).json()["item"]
    endpoint = f"{first_url}relations/{entered['id']}/"
    patch = {"revision": 0, "type": {"key": "friend"}, "targetId": place["id"]}
    assert client.patch(endpoint, patch, content_type="application/json").json()["error"] == (
        "glossary_relation_type_invalid"
    )
    assert client.patch(
        endpoint, {**patch, "targetId": first["id"]}, content_type="application/json",
    ).json()["error"] == "glossary_relation_self"

    other = create_oneshot(client, "Different glossary")["id"]
    unrelated = create_article(
        client, other, categories(client, other)["characters"], "Other character",
    ).json()["article"]
    assert client.patch(
        endpoint, {**patch, "targetId": unrelated["id"]}, content_type="application/json",
    ).status_code == 404

    duplicate = create_article(
        client, manuscript, groups["characters"], "Already linked",
    ).json()["article"]
    assert save_relation(client, first_url, duplicate, "friend").status_code == 201
    conflict = client.patch(
        endpoint, {**patch, "targetId": duplicate["id"]}, content_type="application/json",
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"] == "glossary_relation_duplicate"
    assert entered in relation_list(client, first_url)


def test_type_catalog_filters_each_category_direction_and_validates_writes(client, entries):
    _owner, manuscript, _groups, first, second, place = entries
    first_url = article_path(manuscript, first)
    characters = client.get(f"{first_url}relation-types/?targetId={second['id']}").json()
    types = {item["key"]: item for item in characters["systemTypes"]}
    assert "home" not in types
    assert "allied_with" not in types
    assert types["friend"]["inverse"] == "friend"
    assert types["friend"]["autoReverse"] is False
    assert types["mentor_of"]["inverse"] == "student_of"
    assert types["mentor_of"]["autoReverse"] is True
    assert save_relation(client, first_url, second, "home").json()["error"] == (
        "glossary_relation_type_invalid"
    )

    location = client.get(f"{first_url}relation-types/?targetId={place['id']}").json()
    assert "home" in {item["key"] for item in location["systemTypes"]}
    assert "contains" in {item["key"] for item in location["reverseSystemTypes"]}
    assert "home" not in {item["key"] for item in location["reverseSystemTypes"]}


def test_asymmetric_shared_relation_keeps_colors_when_edited_from_reverse(client, entries):
    _owner, manuscript, _groups, first, second, _place = entries
    first_url = article_path(manuscript, first)
    second_url = article_path(manuscript, second)
    response = save_relation(
        client, first_url, second, "mentor_of", reverseType={"key": "student_of"},
        color="#dc2626", reverseColor="#2563eb",
    )
    assert response.status_code == 201
    created = response.json()["item"]
    assert created["color"] == "#dc2626"
    assert created["reverseColor"] == "#2563eb"
    reverse, = relation_list(client, second_url)
    assert reverse["color"] == "#2563eb"
    assert reverse["reverseColor"] == "#dc2626"

    updated = client.patch(
        f"{second_url}relations/{created['id']}/",
        {
            "revision": 0, "type": {"key": "student_of"}, "reverseType": {"key": "mentor_of"},
            "color": "#16a34a", "reverseColor": "",
        },
        content_type="application/json",
    )
    assert updated.status_code == 200
    assert updated.json()["item"]["reverseColor"] == ""
    forward, = relation_list(client, first_url)
    assert forward["color"] == ""
    assert forward["reverseColor"] == "#16a34a"


def test_custom_types_reuse_ordered_pair_and_survive_category_move(client, entries):
    _owner, manuscript, groups, first, second, place = entries
    first_url = article_path(manuscript, first)
    second_url = article_path(manuscript, second)
    place_url = article_path(manuscript, place)
    response = save_relation(client, first_url, place, {"name": "  Родная   планета "})
    assert response.status_code == 201
    original = response.json()["item"]
    key = original["type"]["key"]
    assert save_relation(client, second_url, place, {"name": "родная планета"}).status_code == 201
    assert GlossaryRelationType.objects.count() == 1
    wrong_pair = save_relation(client, place_url, second, key)
    assert wrong_pair.json()["error"] == "glossary_relation_type_invalid"

    changed = client.patch(
        first_url, {"categoryId": groups["organizations"]}, content_type="application/json",
    )
    assert changed.status_code == 200
    relation, = relation_list(client, first_url)
    assert relation["type"] == {"key": key, "name": "Родная планета"}
    assert relation["target"]["categoryId"] == groups["places"]
    assert client.patch(
        f"{first_url}relations/{original['id']}/",
        {"revision": 0, "type": {"key": key}, "description": "Still used"},
        content_type="application/json",
    ).status_code == 200
    catalog = client.get(f"{first_url}relation-types/?targetId={place['id']}").json()
    assert catalog["customTypes"] == []


def test_duplicate_reverse_rolls_back_first_direction_and_custom_type(client, entries):
    _owner, manuscript, _groups, first, second, _place = entries
    first_url = article_path(manuscript, first)
    second_url = article_path(manuscript, second)
    assert save_relation(client, second_url, first, "enemy").status_code == 201
    duplicate = save_relation(
        client, first_url, second, {"name": "Temporary"},
        reverseType={"key": "enemy"}, independent={},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"] == "glossary_relation_duplicate"
    assert relation_list(client, first_url) == []
    assert GlossaryRelationType.objects.count() == 0
    assert GlossaryRelation.objects.count() == 1
    self_relation = save_relation(client, first_url, first, "friend")
    assert self_relation.json()["error"] == "glossary_relation_self"
    assert save_relation(client, second_url, first, "enemy").status_code == 409


def test_article_deletion_checks_count_and_cascades_in_both_directions(client, entries):
    _owner, manuscript, _groups, first, second, place = entries
    first_url = article_path(manuscript, first)
    second_url = article_path(manuscript, second)
    place_url = article_path(manuscript, place)
    assert save_relation(client, first_url, second, "friend").status_code == 201
    shared = save_relation(
        client, place_url, second, "contains", reverseType={"key": "located_in"},
    )
    assert shared.status_code == 201
    changed = client.delete(f"{second_url}?confirmRelationCount=1")
    assert changed.status_code == 409
    assert changed.json()["relationCount"] == 2

    assert client.delete(f"{second_url}?confirmRelationCount=2").status_code == 200
    assert client.get(first_url).status_code == 200
    assert client.get(place_url).status_code == 200
    assert not GlossaryRelation.objects.exists()
    assert not GlossaryRelationDirection.objects.exists()


def test_scoped_picker_and_shared_series_relations(client, entries, django_user_model):
    owner, manuscript, _groups, standalone, _second, _place = entries
    books = [create_book(client, title)["id"] for title in ("First", "Second")]
    response = client.post("/api/manuscripts/series/", {"title": "Shared relations"})
    series = response.json()["series"]["id"]
    for position, book in enumerate(books, 1):
        assert client.put(
            f"/api/manuscripts/books/{book}/series-membership/",
            {"seriesId": series, "seriesPosition": position},
            content_type="application/json",
        ).status_code == 200
    group = categories(client, books[0])["characters"]
    first = create_article(client, books[0], group, "Adam").json()["article"]
    second = create_article(client, books[1], group, "Robert").json()["article"]
    first_url = article_path(books[0], first)
    assert save_relation(client, first_url, standalone, "friend").status_code == 404
    assert client.get(f"{article_path(manuscript, first)}relations/").status_code == 404
    targets = client.get(f"{first_url}relation-targets/?search=rob&categoryId={group}").json()
    assert [item["id"] for item in targets["items"]] == [second["id"]]
    all_targets = client.get(f"{first_url}relation-targets/").json()
    assert [item["id"] for item in all_targets["items"]] == [second["id"]]
    assert save_relation(client, first_url, second, "friend").status_code == 201
    assert relation_list(client, article_path(books[1], first))[0]["target"]["id"] == second["id"]

    client.force_login(django_user_model.objects.create_user(username="other-relation-owner"))
    assert client.get(f"{first_url}relations/").status_code == 404
    assert save_relation(client, first_url, second, "enemy").status_code == 404
    delete_account_data(owner)
    assert not GlossaryRelation.objects.exists()


@pytest.mark.parametrize("export_format", ["markdown", "html"])
def test_exports_include_relations_for_inactive_glossaries(client, entries, export_format):
    owner, _manuscript, _groups, _first, _second, _place = entries
    book = create_book(client)["id"]
    groups = categories(client, book)
    first = create_article(client, book, groups["characters"], "Adam").json()["article"]
    place = create_article(client, book, groups["places"], "Санкт").json()["article"]
    first_url = article_path(book, first)
    response = save_relation(
        client, first_url, place, {"name": "Родной мир"},
        description="Before the war", color="#112233",
    )
    assert response.status_code == 201
    item = response.json()["item"]
    response = client.post(
        f"{first_url}export/", {"format": export_format}, content_type="application/json",
    )
    assert response.status_code == 200
    with export_archive(response) as archive:
        content = archive.read(archive.namelist()[0]).decode()
        assert all(text in content for text in ("Связи", "Родной мир", "Санкт", "Before the war"))
        assert "<a href=" not in content

    series = client.post("/api/manuscripts/series/", {"title": "Cycle"}).json()["series"]["id"]
    assert client.put(
        f"/api/manuscripts/books/{book}/series-membership/",
        {"seriesId": series, "seriesPosition": 1},
        content_type="application/json",
    ).status_code == 200
    job = AccountExport.objects.create(
        owner=owner, glossary_format=export_format, manuscript_format="markdown",
    )
    build = build_account_export(job)
    with build.file, zipfile.ZipFile(build.file) as archive:
        manifest = json.loads(archive.read("manifest.json"))
        source = next(entry for entry in manifest["glossaryArticles"] if entry["id"] == first["id"])
        target = next(entry for entry in manifest["glossaryArticles"] if entry["id"] == place["id"])
        assert "/_inactive/glossary/" in source["path"]
        assert source["relations"] == [{
            "id": item["id"], "sourceId": first["id"], "targetId": place["id"],
            "type": item["type"], "description": "Before the war", "color": "#112233",
        }]
        assert manifest["glossaryRelationTypes"][0]["id"] == item["type"]["key"]
        assert manifest["glossaryRelationTypes"][0]["sourceCategoryId"] == groups["characters"]
        relative = quote(
            posixpath.relpath(target["path"], posixpath.dirname(source["path"])), safe="/",
        )
        link = (
            f"[Санкт]({relative})" if export_format == "markdown"
            else f'<a href="{relative}">Санкт</a>'
        )
        assert link in archive.read(source["path"]).decode()
    delete_account_data(owner)
    assert not GlossaryRelationType.objects.exists()
    assert not GlossaryRelationDirection.objects.exists()
