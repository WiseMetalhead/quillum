from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0031_keeper_tier_label")]

    operations = [
        migrations.AddField(
            model_name="user",
            name="last_opened_manuscript",
            field=models.UUIDField(blank=True, editable=False, null=True),
        ),
    ]
