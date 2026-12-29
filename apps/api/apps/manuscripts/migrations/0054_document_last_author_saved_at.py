from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("manuscripts", "0053_glossary_manual_mentions"),
    ]

    operations = [
        migrations.AddField(
            model_name="document",
            name="last_author_saved_at",
            field=models.DateTimeField(blank=True, editable=False, null=True),
        ),
    ]
