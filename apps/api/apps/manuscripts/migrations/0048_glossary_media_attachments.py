from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("manuscripts", "0047_glossary_relation_direction_color")]

    operations = [
        migrations.AlterField(
            model_name="glossaryasset",
            name="kind",
            field=models.CharField(
                choices=[
                    ("thumbnail", "Thumbnail"),
                    ("cover", "Cover"),
                    ("illustration", "Illustration"),
                    ("attachment", "Attachment"),
                ],
                max_length=16,
            ),
        ),
        migrations.AddConstraint(
            model_name="glossaryasset",
            constraint=models.UniqueConstraint(
                fields=["article", "media"],
                condition=models.Q(kind="attachment"),
                name="unique_glossary_article_media_attachment",
            ),
        ),
    ]
