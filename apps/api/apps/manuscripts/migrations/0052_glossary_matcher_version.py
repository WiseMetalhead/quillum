from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("manuscripts", "0051_glossary_backfill_schedule"),
    ]

    operations = [
        migrations.AddField(
            model_name="documentglossaryscan",
            name="result_matcher_version",
            field=models.PositiveSmallIntegerField(default=0),
        ),
    ]
