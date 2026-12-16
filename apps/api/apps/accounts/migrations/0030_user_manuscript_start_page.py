from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0029_belarusian_language")]

    operations = [
        migrations.AddField(
            model_name="user",
            name="start_page",
            field=models.CharField(
                choices=[
                    ("manuscripts", "Manuscripts"),
                    ("last_manuscript", "Last opened manuscript"),
                ],
                default="manuscripts",
                max_length=16,
            ),
        ),
        migrations.AddField(
            model_name="user",
            name="last_author_manuscript",
            field=models.UUIDField(blank=True, editable=False, null=True),
        ),
        migrations.AddField(
            model_name="user",
            name="last_editor_manuscript",
            field=models.UUIDField(blank=True, editable=False, null=True),
        ),
    ]
