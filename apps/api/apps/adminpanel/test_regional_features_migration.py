from importlib import import_module
from types import SimpleNamespace

import pytest
from django.contrib.contenttypes.models import ContentType
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

from .models import ServiceSetting

MIGRATION = "0007_enable_regional_features_on_existing_installations"
SETTING = "regional_features_enabled"


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("existing_installation", "stored_value", "expected"),
    [(False, None, None), (True, None, True), (True, False, False)],
)
def test_regional_features_backfill(existing_installation, stored_value, expected):
    account_type = ContentType.objects.filter(app_label="accounts", model="user")
    assert account_type.exists()
    if not existing_installation:
        account_type.update(model="user-before-post-migrate")

    ServiceSetting.objects.filter(pk=SETTING).delete()
    if stored_value is not None:
        ServiceSetting.objects.create(key=SETTING, value=stored_value)

    migration = import_module(f"apps.adminpanel.migrations.{MIGRATION}")
    state = MigrationExecutor(connection).loader.project_state([("adminpanel", MIGRATION)])
    migration.enable_on_existing_installations(state.apps, SimpleNamespace(connection=connection))

    value = ServiceSetting.objects.filter(pk=SETTING).values_list("value", flat=True).first()
    assert value is expected
