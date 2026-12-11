from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0028_editor_workspace_capability"),
    ]

    operations = [
        migrations.AlterField(
            model_name="user",
            name="language",
            field=models.CharField(
                choices=[("en", "English"), ("ru", "Russian"), ("be", "Belarusian")],
                default="en",
                max_length=16,
            ),
        ),
    ]
