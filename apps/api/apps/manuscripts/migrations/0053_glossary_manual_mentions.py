import gzip
import json

from django.db import migrations, models
from django.db.migrations.exceptions import IrreversibleError


def upgrade_document_schema(apps, schema_editor):
    for model_name in ("Document", "DocumentCollaborationState"):
        model = apps.get_model("manuscripts", model_name)
        model.objects.using(schema_editor.connection.alias).filter(schema_version__lt=4).update(
            schema_version=4,
        )


def has_glossary_mention(content):
    return any(
        mark.get("type") == "glossaryMention"
        for block in content.get("content", [])
        for node in block.get("content", [])
        for mark in node.get("marks", [])
    )


def downgrade_document_schema(apps, schema_editor):
    alias = schema_editor.connection.alias
    associations = apps.get_model("manuscripts", "DocumentGlossaryAssociation").objects.using(alias)
    documents = apps.get_model("manuscripts", "Document").objects.using(alias)
    versions = apps.get_model("manuscripts", "DocumentVersion").objects.using(alias)
    collaboration = apps.get_model("manuscripts", "DocumentCollaborationState").objects.using(alias)

    version_four_documents = documents.filter(schema_version=4)
    version_four_snapshots = versions.filter(schema_version=4)
    if (
        associations.filter(mention_id__isnull=False).exists()
        or any(
            has_glossary_mention(content)
            for content in version_four_documents.values_list("content", flat=True).iterator()
        )
        or any(
            has_glossary_mention(json.loads(gzip.decompress(bytes(data)))["content"])
            for data in version_four_snapshots.values_list("snapshot_data", flat=True).iterator()
        )
    ):
        raise IrreversibleError(
            "Cannot downgrade the document schema while manual Glossary mentions exist."
        )

    version_four_documents.update(schema_version=3)
    version_four_snapshots.update(schema_version=3)
    collaboration.filter(schema_version=4).update(schema_version=3)


class Migration(migrations.Migration):
    dependencies = [
        ("manuscripts", "0052_glossary_matcher_version"),
    ]

    operations = [
        migrations.AddField(
            model_name="documentglossaryassociation",
            name="mention_id",
            field=models.UUIDField(editable=False, null=True, unique=True),
        ),
        migrations.AlterField(
            model_name="document",
            name="schema_version",
            field=models.PositiveSmallIntegerField(default=4),
        ),
        migrations.AlterField(
            model_name="documentcollaborationstate",
            name="schema_version",
            field=models.PositiveSmallIntegerField(default=4),
        ),
        migrations.RunPython(upgrade_document_schema, downgrade_document_schema),
    ]
