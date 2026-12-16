from django.db import migrations, models


TIER_CHOICES = [
    ("novice", "Novice"),
    ("author", "Author"),
    ("believer", "Believer"),
    ("god", "Keeper"),
]


class Migration(migrations.Migration):
    dependencies = [("accounts", "0030_user_manuscript_start_page")]

    operations = [
        migrations.AlterField(
            model_name="user",
            name="tier",
            field=models.CharField(choices=TIER_CHOICES, default="novice", max_length=16),
        ),
        migrations.AlterField(
            model_name="tieractivityprogress",
            name="tier",
            field=models.CharField(choices=TIER_CHOICES, max_length=16),
        ),
    ]
