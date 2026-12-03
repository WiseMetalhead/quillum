import json
import posixpath
import zipfile
from urllib.parse import quote

import pytest

from apps.accounts.account_exports import build_account_export
from apps.accounts.models import AccountExport
from apps.accounts.services import delete_account_data
from apps.audit.models import AuditEvent

from .models import (
    GlossaryArticleAttributeValue,
    GlossaryAttributeArticleReference,
    GlossaryAttributeDefinition,
)
from .test_glossary import (
    create_article,
    create_book,
    create_oneshot,
    export_archive,
    glossary_context,
)

pytestmark = pytest.mark.django_db


@pytest.fixture
def glossary(client, django_user_model):
    owner = django_user_model.objects.create_user(username="attribute-owner", language="ru")
    client.force_login(owner)
    manuscript_id = create_oneshot(client)["id"]
    categories = {
        row["systemKey"]: row["id"]
        for row in glossary_context(client, manuscript_id)["categories"]
    }
    return owner, manuscript_id, categories


def root(manuscript_id):
    return f"/api/manuscripts/{manuscript_id}/glossary"


def definitions_path(manuscript_id, category_id):
    return f"{root(manuscript_id)}/categories/{category_id}/attributes/"


def create_custom_category(client, manuscript_id):
    response = client.post(
        f"{root(manuscript_id)}/categories/",
        {"name": "Navigation", "icon": "game-icons:anchor"},
        content_type="application/json",
    )
    assert response.status_code == 201, response.json()
    return response.json()["category"]["id"]


def article_path(manuscript_id, article_id):
    return f"{root(manuscript_id)}/articles/{article_id}/"


def create_field(client, path, kind, name=None):
    response = client.post(
        path, {"kind": kind, "name": name or kind}, content_type="application/json"
    )
    assert response.status_code == 201, response.json()
    return response.json()["field"]["id"]


def save_values(client, path, values, revision=0):
    return client.patch(
        f"{path}attributes/", {"revision": revision, "values": values},
        content_type="application/json",
    )


def test_character_fields_are_optional_shared_and_hide_preserves_values(client, glossary):
    _owner, manuscript, groups = glossary
    first = create_article(client, manuscript, groups["characters"], "A").json()["article"]
    second = create_article(client, manuscript, groups["characters"], "B").json()["article"]
    first_url = article_path(manuscript, first["id"])
    second_url = article_path(manuscript, second["id"])
    base = definitions_path(manuscript, groups["characters"])
    fields = client.get(f"{first_url}attributes/").json()["fields"]
    assert [field["systemKey"] for field in fields] == [
        "age", "race", "gender", "status", "occupation"
    ]
    assert all(field["value"] is None for field in fields)
    custom_category = create_custom_category(client, manuscript)
    assert client.get(definitions_path(manuscript, custom_category)).json() == {"fields": []}

    age = fields[0]["id"]
    profession = create_field(client, base, "text", "Navigation role")
    saved = save_values(client, first_url, {age: "Около 300 лет", profession: "Private role"})
    assert saved.status_code == 200
    assert saved.json()["revision"] == 1
    assert client.get(first_url).json()["article"]["saveGeneration"] == first["saveGeneration"]
    second_fields = client.get(f"{second_url}attributes/").json()["fields"]
    assert next(field for field in second_fields if field["id"] == profession)["value"] is None

    hidden = client.patch(f"{base}{age}/", {"hidden": True}, content_type="application/json")
    assert hidden.status_code == 200
    visible_fields = client.get(f"{first_url}attributes/").json()["fields"]
    assert age not in {field["id"] for field in visible_fields}
    shown = client.patch(f"{base}{age}/", {"hidden": False}, content_type="application/json")
    assert shown.status_code == 200
    assert client.get(f"{first_url}attributes/").json()["fields"][0]["value"] == "Около 300 лет"
    event = AuditEvent.objects.get(
        event="manuscript.glossary_attributes_updated", payload__action="values_updated",
    )
    assert "Около 300 лет" not in str(event.payload)
    assert "Private role" not in str(event.payload)


@pytest.mark.parametrize(
    ("category", "expected"),
    [
        ("places", [
            ("placeType", "text"), ("world", "textOrArticle"), ("parentPlace", "textOrArticle"),
        ]),
        ("races", [
            ("raceType", "text"), ("placeOfOrigin", "article"), ("range", "articleList"),
        ]),
        ("organizations", [
            ("organizationType", "text"), ("organizationStatus", "text"),
            ("leader", "article"), ("headquarters", "article"),
        ]),
        ("flora", [("floraType", "text"), ("growingLocations", "articleList")]),
        ("fauna", [("faunaType", "text"), ("distribution", "articleList")]),
        ("items", [("itemType", "text"), ("owner", "article")]),
    ],
)
def test_system_categories_offer_optional_presets(client, glossary, category, expected):
    _owner, manuscript, groups = glossary
    article = create_article(client, manuscript, groups[category], "Entry").json()["article"]
    fields = client.get(f"{article_path(manuscript, article['id'])}attributes/").json()["fields"]
    assert [(field["systemKey"], field["kind"]) for field in fields] == expected
    assert all(not field["hidden"] and field["value"] is None for field in fields)


def test_place_presets_allow_text_and_world_links_to_custom_categories(client, glossary):
    _owner, manuscript, groups = glossary
    region = create_article(client, manuscript, groups["places"], "Region").json()["article"]
    town = create_article(client, manuscript, groups["places"], "Town").json()["article"]
    custom_category = create_custom_category(client, manuscript)
    world = create_article(client, manuscript, custom_category, "Atlas").json()["article"]
    url = article_path(manuscript, town["id"])
    fields = {
        field["systemKey"]: field for field in client.get(f"{url}attributes/").json()["fields"]
    }
    parent_field = fields["parentPlace"]
    world_field = fields["world"]
    assert parent_field["targetCategoryKeys"] == ["places"]
    assert "targetCategoryKeys" not in world_field

    text = save_values(client, url, {
        parent_field["id"]: {"text": "The Valley"},
        world_field["id"]: {"text": "A world without an article"},
    })
    assert text.status_code == 200
    wrong_parent = save_values(
        client, url, {parent_field["id"]: {"articleId": world["id"]}}, revision=1,
    )
    assert wrong_parent.json()["error"] == "glossary_attribute_invalid_target"
    linked = save_values(client, url, {
        parent_field["id"]: {"articleId": region["id"]},
        world_field["id"]: {"articleId": world["id"]},
    }, revision=1)
    assert linked.status_code == 200
    values = {field["systemKey"]: field["value"] for field in linked.json()["fields"]}
    assert values["parentPlace"] == {"article": {"id": region["id"], "title": "Region"}}
    assert values["world"] == {"article": {"id": world["id"], "title": "Atlas"}}

    parent_url = article_path(manuscript, region["id"])
    base = definitions_path(manuscript, groups["places"])
    hidden = client.patch(
        f"{base}{parent_field['id']}/", {"hidden": True}, content_type="application/json",
    )
    assert hidden.status_code == 200
    blocked = client.patch(
        parent_url, {"categoryId": custom_category}, content_type="application/json",
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"] == "glossary_attribute_category_referenced"
    assert blocked.json()["references"] == [{"id": town["id"], "title": "Town"}]
    moved = client.patch(
        article_path(manuscript, world["id"]),
        {"categoryId": groups["places"]},
        content_type="application/json",
    )
    assert moved.status_code == 200


def test_owner_accepts_characters_and_organizations(client, glossary):
    _owner, manuscript, groups = glossary
    item = create_article(client, manuscript, groups["items"], "Key").json()["article"]
    holder = create_article(client, manuscript, groups["organizations"], "Guild").json()["article"]
    person = create_article(client, manuscript, groups["characters"], "Keeper").json()["article"]
    url = article_path(manuscript, item["id"])
    field = next(
        field for field in client.get(f"{url}attributes/").json()["fields"]
        if field["systemKey"] == "owner"
    )
    assert field["targetCategoryKeys"] == ["characters", "organizations"]
    assert save_values(client, url, {field["id"]: person["id"]}).status_code == 200
    assert save_values(client, url, {field["id"]: holder["id"]}, revision=1).status_code == 200
    moved = client.patch(
        article_path(manuscript, holder["id"]),
        {"categoryId": groups["characters"]},
        content_type="application/json",
    )
    assert moved.status_code == 200


def test_typed_values_validate_as_a_batch_and_choices_keep_stable_ids(client, glossary):
    _owner, manuscript, _groups = glossary
    category = create_custom_category(client, manuscript)
    base = definitions_path(manuscript, category)
    article = create_article(client, manuscript, category, "Map").json()["article"]
    target = create_article(client, manuscript, category, "Tower").json()["article"]
    source_url = article_path(manuscript, article["id"])
    kinds = (
        "text", "number", "date", "boolean", "choice", "multipleChoice", "article", "articleList",
    )
    fields = {kind: create_field(client, base, kind) for kind in kinds}

    def option(kind, name):
        response = client.post(
            f"{base}{fields[kind]}/options/", {"name": name}, content_type="application/json",
        )
        assert response.status_code == 201
        return response.json()["optionId"]

    choice = option("choice", "Known")
    first = option("multipleChoice", "Warm")
    second = option("multipleChoice", "Dry")
    invalid = save_values(
        client, source_url, {fields["text"]: "Lands", fields["date"]: "2025-02-29"}
    )
    assert invalid.status_code == 400
    stored = GlossaryArticleAttributeValue.objects.filter(article__public_id=article["id"])
    assert not stored.exists()

    values = {
        fields["text"]: "Lands",
        fields["number"]: 1.5,
        fields["date"]: "2024-02-29",
        fields["boolean"]: False,
        fields["choice"]: choice,
        fields["multipleChoice"]: [second, first],
        fields["article"]: target["id"],
        fields["articleList"]: [target["id"]],
    }
    saved = save_values(client, source_url, values)
    assert saved.status_code == 200, saved.json()
    result = {field["kind"]: field["value"] for field in saved.json()["fields"]}
    assert result == {
        "text": "Lands", "number": 1.5, "date": "2024-02-29", "boolean": False,
        "choice": choice, "multipleChoice": [first, second],
        "article": {"id": target["id"], "title": "Tower"},
        "articleList": [{"id": target["id"], "title": "Tower"}],
    }
    unchanged = save_values(client, source_url, values, revision=1)
    assert unchanged.json()["revision"] == 1
    stale = save_values(client, source_url, {fields["text"]: "New"}, revision=0)
    assert stale.status_code == 409
    assert stale.json()["revision"] == 1
    assert stale.json()["error"] == "glossary_attribute_conflict"

    option_url = f"{base}{fields['choice']}/options/{choice}/"
    assert client.delete(option_url).json()["error"] == "glossary_attribute_option_in_use"
    changed = client.patch(option_url, {"name": "Charted"}, content_type="application/json")
    assert changed.json()["field"]["options"] == [{"id": choice, "name": "Charted"}]
    assert save_values(client, source_url, {fields["choice"]: None}, revision=1).status_code == 200
    assert client.delete(option_url).status_code == 200

    delete = f"{base}{fields['text']}/"
    assert client.delete(delete).status_code == 409
    removed = client.delete(delete, {"confirm": True}, content_type="application/json")
    assert removed.status_code == 200
    assert not GlossaryArticleAttributeValue.objects.filter(
        definition__public_id=fields["text"]
    ).exists()


def test_reference_and_category_move_rules_with_hidden_values(client, glossary, django_user_model):
    _owner, manuscript, groups = glossary
    source = create_article(client, manuscript, groups["characters"], "Wizard").json()["article"]
    race = create_article(client, manuscript, groups["races"], "Sylph").json()["article"]
    place = create_article(client, manuscript, groups["places"], "Harbor").json()["article"]
    source_url = article_path(manuscript, source["id"])
    race_url = article_path(manuscript, race["id"])
    base = definitions_path(manuscript, groups["characters"])
    destination_field = create_field(
        client, definitions_path(manuscript, groups["places"]), "text", "Location marker",
    )
    definitions = client.get(base).json()["fields"]
    race_field = next(field["id"] for field in definitions if field["systemKey"] == "race")
    wrong = save_values(client, source_url, {race_field: {"articleId": place["id"]}})
    assert wrong.status_code == 400
    assert wrong.json()["error"] == "glossary_attribute_invalid_target"
    assert save_values(client, source_url, {race_field: {"text": "Spirit"}}).status_code == 200

    relation = save_values(client, source_url, {race_field: {"articleId": race["id"]}}, revision=1)
    assert relation.status_code == 200
    hidden = client.patch(f"{base}{race_field}/", {"hidden": True}, content_type="application/json")
    assert hidden.status_code == 200
    denied = client.delete(race_url)
    assert denied.status_code == 409
    assert denied.json()["references"] == [{"id": source["id"], "title": "Wizard"}]
    move = {"categoryId": groups["places"]}
    denied = client.patch(race_url, move, content_type="application/json")
    assert denied.status_code == 409
    assert denied.json()["error"] == "glossary_attribute_race_referenced"

    blocked = client.patch(source_url, move, content_type="application/json")
    assert blocked.status_code == 409
    assert blocked.json()["attributesRevision"] == 2
    assert client.patch(
        source_url, {**move, "confirmAttributesRevision": 1}, content_type="application/json",
    ).status_code == 409
    assert client.patch(
        source_url, {**move, "confirmAttributesRevision": 2}, content_type="application/json",
    ).status_code == 200
    assert client.get(source_url).json()["article"]["categoryId"] == groups["places"]
    destination_fields = client.get(f"{source_url}attributes/").json()["fields"]
    assert any(field["id"] == destination_field for field in destination_fields)
    assert all(field["value"] is None for field in destination_fields)
    assert not GlossaryArticleAttributeValue.objects.filter(
        article__public_id=source["id"]
    ).exists()
    assert client.delete(race_url).status_code == 200

    other = django_user_model.objects.create_user(username="other-attribute-owner")
    client.force_login(other)
    assert client.get(f"{source_url}attributes/").status_code == 404
    assert client.get(base).status_code == 404


def test_series_attributes_export_and_cascade_with_account(client, glossary):
    owner, _manuscript, _groups = glossary
    first_book = create_book(client, "Volume one")["id"]
    second_book = create_book(client, "Volume two")["id"]
    series = client.post("/api/manuscripts/series/", {"title": "Cycle"}).json()["series"]["id"]
    for position, book in enumerate((first_book, second_book), 1):
        response = client.put(
            f"/api/manuscripts/books/{book}/series-membership/",
            {"seriesId": series, "seriesPosition": position},
            content_type="application/json",
        )
        assert response.status_code == 200

    groups = {
        row["systemKey"]: row["id"] for row in glossary_context(client, first_book)["categories"]
    }
    source = create_article(client, first_book, groups["characters"], "Wizard").json()["article"]
    race = create_article(client, second_book, groups["races"], "Sylph").json()["article"]
    base = definitions_path(first_book, groups["characters"])
    definitions = {field["systemKey"]: field["id"] for field in client.get(base).json()["fields"]}
    source_url = article_path(second_book, source["id"])
    assert save_values(client, source_url, {
        definitions["race"]: {"articleId": race["id"]},
        definitions["age"]: "Ancient",
        definitions["status"]: "Concealed",
    }).status_code == 200
    status_url = f"{base}{definitions['status']}/"
    hidden = client.patch(status_url, {"hidden": True}, content_type="application/json")
    assert hidden.status_code == 200

    for export_format in ("markdown", "html"):
        response = client.post(
            f"{source_url}export/", {"format": export_format}, content_type="application/json"
        )
        assert response.status_code == 200
        with export_archive(response) as archive:
            rendered = archive.read(archive.namelist()[0]).decode()
        assert "Обзор" in rendered
        race_line = "- **Раса** — Sylph" if export_format == "markdown" else (
            "<dt>Раса</dt><dd>Sylph</dd>"
        )
        assert race_line in rendered
        assert "Ancient" in rendered
        assert "Concealed" not in rendered

        job = AccountExport.objects.create(
            owner=owner, manuscript_format="markdown", glossary_format=export_format,
        )
        build = build_account_export(job)
        with build.file, zipfile.ZipFile(build.file) as archive:
            manifest = json.loads(archive.read("manifest.json"))
            source_entry = next(
                item for item in manifest["glossaryArticles"] if item["id"] == source["id"]
            )
            target_entry = next(
                item for item in manifest["glossaryArticles"] if item["id"] == race["id"]
            )
            category = next(
                item for item in manifest["glossaryCategories"]
                if item["id"] == groups["characters"]
            )
            hidden_ids = {row["id"] for row in category["attributeDefinitions"] if row["hidden"]}
            assert definitions["status"] in hidden_ids
            assert source_entry["attributeValues"][definitions["status"]] == "Concealed"
            rendered = archive.read(source_entry["path"]).decode()
            target_path = posixpath.relpath(
                target_entry["path"], posixpath.dirname(source_entry["path"]),
            )
            target_url = quote(target_path, safe="/")
            link = f"[Sylph]({target_url})" if export_format == "markdown" else (
                f'<a href="{target_url}">Sylph</a>'
            )
            assert link in rendered
        job.delete()

    delete_account_data(owner)
    assert not GlossaryArticleAttributeValue.objects.exists()
    assert not GlossaryAttributeArticleReference.objects.exists()
    assert not GlossaryAttributeDefinition.objects.exists()
