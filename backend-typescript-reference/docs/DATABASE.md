# Модель данных PostgreSQL

## Группы таблиц

- Identity: `roles`, `users`, `sessions`.
- Sales: `clients`, `deals`, `deal_events`, `appointments`.
- Catalog: `cars`, `trims`, `colors`, `car_colors`, `inventory_vehicles`.
- Finance: `credit_applications`, `credit_decisions`, `payment_operations`.
- Documents: `contracts`, `signature_requests`.
- Feedback: `ratings`.
- Reliability: `external_events`, `idempotency_records`, `notification_outbox`, `audit_logs`.

## Типы и идентификаторы

Основные сущности используют UUID. Время хранится как `timestamptz` в UTC, локальное представление использует `Asia/Tashkent`. Денежные поля — `numeric(18,0)`; JSON API представляет их строками, чтобы избежать потери точности JavaScript.

## Ограничения

- Уникальные: login, role code, VIN, contract number, `(provider,event_id)`, `(actor_id,operation,key)`.
- Внешние ключи запрещают висячие ссылки.
- `version >= 1`.
- Оценки 1–5.
- Время окончания записи позже начала.
- PostgreSQL exclusion constraints не допускают пересечение активных записей одного менеджера и одного VIN.
- Частичный уникальный индекс разрешает только одну активную кредитную заявку на сделку.

## Индексы

Основные выборки индексируются по менеджеру/стадии, автору, датам создания и закрытия, `debt_deadline`, расписанию, внешним идентификаторам и состояниям outbox.

## Seed

Seed идемпотентно создаёт четыре роли, десять сотрудников с хешированными demo-паролями, 11 моделей BYD, комплектации, цвета, складские VIN, клиентов и сделки по всем стадиям. Повторный запуск выполняет upsert по устойчивым идентификаторам и не удаляет пользовательские записи.

## Миграции

Миграции только поступательные. `DROP`, `TRUNCATE` и `db:reset` не выполняются автоматически. SQL-ограничения, которых нет в Prisma schema, находятся в migration SQL и проверяются integration tests.

