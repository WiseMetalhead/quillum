from django.db import migrations, models


def upgrade_document_schema(apps, schema_editor):
    for model_name in ("Document", "DocumentCollaborationState"):
        model = apps.get_model("manuscripts", model_name)
        model.objects.using(schema_editor.connection.alias).filter(schema_version__lt=4).update(
            schema_version=4,
        )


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
        migrations.RunPython(upgrade_document_schema),
    ]
