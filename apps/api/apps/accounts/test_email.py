from unittest.mock import patch

import pytest

from apps.accounts.email import (
    EMAIL_COPY,
    format_email_minutes,
    render_templated_email,
    runtime_email_connection,
)
from apps.accounts.models import User
from apps.adminpanel.runtime_settings import set_runtime_override


def test_email_templates_cover_supported_account_languages():
    supported_languages = {code for code, _ in User.LANGUAGE_CHOICES}
    for translations in EMAIL_COPY.values():
        assert translations.keys() == supported_languages


def test_belarusian_password_reset_email():
    assert [format_email_minutes(minutes, "be") for minutes in (1, 2, 5, 11, 21)] == [
        "1 хвіліну",
        "2 хвіліны",
        "5 хвілін",
        "11 хвілін",
        "21 хвіліну",
    ]
    subject, body, html = render_templated_email(
        "password_reset_code",
        language="be",
        context={"code": "123456", "expires_in": "5 хвілін"},
    )
    assert subject == "Скіньце пароль Quillum"
    assert "Код скіду пароля: 123456" in body
    assert "Код дзейнічае яшчэ 5 хвілін." in body
    assert '<html lang="be">' in html
    assert "123456" in html


@pytest.mark.django_db
def test_runtime_email_connection_builds_smtp_backend(monkeypatch):
    for env_name in (
        "DJANGO_EMAIL_BACKEND",
        "DJANGO_EMAIL_HOST",
        "DJANGO_EMAIL_PORT",
        "DJANGO_EMAIL_HOST_USER",
        "DJANGO_EMAIL_HOST_PASSWORD",
        "DJANGO_EMAIL_USE_TLS",
        "DJANGO_EMAIL_USE_SSL",
        "DJANGO_EMAIL_TIMEOUT",
    ):
        monkeypatch.delenv(env_name, raising=False)
    set_runtime_override("email_backend", "smtp")
    set_runtime_override("email_host", "smtp.example.test")
    set_runtime_override("email_port", 587)
    set_runtime_override("email_host_user", "quillum")
    set_runtime_override("email_host_password", "smtp-password")
    set_runtime_override("email_use_tls", True)
    set_runtime_override("email_use_ssl", False)
    set_runtime_override("email_timeout_seconds", 10)

    with (
        patch("apps.accounts.email.running_pytest", return_value=False),
        patch("apps.accounts.email.get_connection") as get_connection,
    ):
        runtime_email_connection()

    get_connection.assert_called_once_with(
        backend="django.core.mail.backends.smtp.EmailBackend",
        host="smtp.example.test",
        port=587,
        username="quillum",
        password="smtp-password",
        use_tls=True,
        use_ssl=False,
        timeout=10,
        fail_silently=False,
    )
