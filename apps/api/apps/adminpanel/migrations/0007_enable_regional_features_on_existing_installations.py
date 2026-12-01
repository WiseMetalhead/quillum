from django.db import migrations


def enable_on_existing_installations(apps, schema_editor):
    database = schema_editor.connection.alias
    content_types = apps.get_model("contenttypes", "ContentType").objects.using(database)
    # Django creates this content type in post_migrate, after a clean install's migrations.
    if content_types.filter(app_label="accounts", model="user").exists():
        settings = apps.get_model("adminpanel", "ServiceSetting").objects.using(database)
        settings.get_or_create(key="regional_features_enabled", defaults={"value": True})


class Migration(migrations.Migration):
    dependencies = [
        ("adminpanel", "0006_finalize_plaintext"),
        ("contenttypes", "0002_remove_content_type_name"),
    ]

    operations = [migrations.RunPython(enable_on_existing_installations, migrations.RunPython.noop)]
