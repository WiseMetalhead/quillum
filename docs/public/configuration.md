# Конфигурация

## Профиль развёртывания

Production Compose всегда задаёт `QUILLUM_ENVIRONMENT=production`. Публичный HTTPS origin из
`QUILLUM_PUBLIC_ORIGIN` определяет allowed host, CORS/CSRF origins, secure cookies, HSTS и WebAuthn
RP ID.

Значение должно быть origin без credentials, path, query и fragment.

## Секреты

`scripts/public/init.sh` создаёт локальные файлы:

- `.secrets/django_secret_key`;
- `.secrets/collaboration_internal_secret`;
- `.secrets/postgres_password`;
- `.secrets/bootstrap_admin_password`;
- `.secrets/oidc_client_secret` (пустой до настройки провайдера).

Они монтируются через Compose secrets и не должны попадать в Git, образ или логи. Само приложение
поддерживает прямые переменные окружения с приоритетом над соответствующими `*_FILE`, однако
публичный Compose намеренно передаёт production-секреты только файлами.

Первичный администратор создаётся только один раз и только в пустой базе. Production отказывается
запускаться с пустым паролем или `changeme`.

## OpenID Connect

На чистом Compose-инстансе OpenID Connect настраивается в Product Admin. Значения хранятся в
PostgreSQL вместе с остальными данными приложения. Callback URL:
`https://ваш-домен/api/auth/oidc/callback/`.

Оператор может вместо этого задать deployment-owned конфигурацию через переменные:

- `QUILLUM_OIDC_ENABLED`;
- `OIDC_DISCOVERY_URL`;
- `OIDC_ISSUER`;
- `OIDC_CLIENT_ID`;
- `OIDC_CLIENT_SECRET` или `OIDC_CLIENT_SECRET_FILE`;
- `OIDC_PROVIDER_NAME`.

При `QUILLUM_OIDC_ENABLED=true` Compose считает все эти значения принадлежащими развёртыванию: Product Admin
показывает их как заблокированные. Запишите client secret в `.secrets/oidc_client_secret`, оставьте права
файла `0600`; запуск блокируется, пока обязательные значения не заданы.

Провайдер должен поддерживать Authorization Code Flow, discovery metadata и стандартные claims
`iss`, `sub`, `preferred_username`/`username`, `email`, `email_verified`.

## Региональные функции

Переключатель находится в **Админка → Настройки → Общие настройки**. Он управляет Лентой,
её фоновым обновлением и ссылками на региональные сервисы в профиле автора и при первом входе.
На новых установках функции выключены, а при обновлении существующих остаются включёнными.

Чтобы закрепить настройку на уровне развёртывания, добавьте
`QUILLUM_REGIONAL_FEATURES_ENABLED=true` или `false` в файл окружения Compose. На Cloudron
используйте `cloudron env set --app <домен> QUILLUM_REGIONAL_FEATURES_ENABLED=true`.
При заданной переменной админка показывает действующее значение и его источник.
Без переменной настройку можно изменить в админке. Сброс выключает региональные функции.

## Анализ упоминаний глоссария

По умолчанию анализ запускается для всех пользователей каждые 60 минут. Суперадминистратор может
изменить интервал или выключить расписание в разделе **Админка → Обслуживание**. Там же можно
запустить анализ вручную для всех пользователей или одного владельца рукописи.

Параметры развёртывания `QUILLUM_GLOSSARY_AUTO_SCAN_ENABLED` (`true` или `false`) и
`QUILLUM_GLOSSARY_AUTO_SCAN_INTERVAL_MINUTES` (от 5 до 10 080) закрепляют соответствующие значения
в интерфейсе. Сервер анализирует сохранённые документы по одному, чтобы ограничить нагрузку
фоновой очереди.

## Доверенный proxy

`QUILLUM_TRUSTED_PROXY_IPS` принимает IP-адреса и CIDR через запятую. Доверие разрешает использовать
нормализованный `X-Forwarded-For` для audit и rate limiting. Не добавляйте публичные сети или
произвольный `0.0.0.0/0`.

## Данные

PostgreSQL — источник долговременного структурированного состояния. Media и временные экспорты
находятся в `media_data`. Redis используется как cache, broker и realtime channel layer; он не
заменяет PostgreSQL backup.
