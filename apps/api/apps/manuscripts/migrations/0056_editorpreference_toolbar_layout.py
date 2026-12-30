from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("manuscripts", "0055_manuscript_export_profile"),
    ]

    operations = [
        migrations.AddField(
            model_name="editorpreference",
            name="toolbar_layout",
            field=models.CharField(
                choices=[("classic", "Classic"), ("bottom", "Bottom"), ("contextual", "Contextual")],
                default="classic",
                max_length=10,
            ),
        ),
    ]
