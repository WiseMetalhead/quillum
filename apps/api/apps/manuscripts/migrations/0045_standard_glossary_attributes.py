from itertools import islice

from django.db import migrations


FIELDS = {
    "places": (("placeType", "text"), ("world", "textOrArticle"), ("parentPlace", "textOrArticle")),
    "races": (("raceType", "text"), ("placeOfOrigin", "article"), ("range", "articleList")),
    "organizations": (
        ("organizationType", "text"), ("organizationStatus", "text"),
        ("leader", "article"), ("headquarters", "article"),
    ),
    "flora": (("floraType", "text"), ("growingLocations", "articleList")),
    "fauna": (("faunaType", "text"), ("distribution", "articleList")),
    "items": (("itemType", "text"), ("owner", "article")),
}


def seed_standard_fields(apps, schema_editor):
    Category = apps.get_model("manuscripts", "GlossaryCategory")
    Definition = apps.get_model("manuscripts", "GlossaryAttributeDefinition")
    database = schema_editor.connection.alias
    categories = (
        Category.objects.using(database)
        .filter(system_key__in=FIELDS)
        .values_list("id", "system_key")
        .iterator()
    )
    fields = (
        Definition(category_id=category_id, system_key=key, kind=kind, position=position)
        for category_id, system_key in categories
        for position, (key, kind) in enumerate(FIELDS[system_key])
    )
    while batch := list(islice(fields, 1000)):
        Definition.objects.using(database).bulk_create(batch, ignore_conflicts=True)


class Migration(migrations.Migration):
    dependencies = [
        ("manuscripts", "0044_glossary_attributes"),
    ]

    operations = [
        migrations.RunPython(seed_standard_fields, migrations.RunPython.noop),
    ]
