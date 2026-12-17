# AutoDrive Backend

Contract-first backend для AutoDrive CRM. Frontend использует API при запуске
через Vite, а production-сборка сохраняет автономный режим `file://` с
`localStorage`.

## Стек и архитектура

- Node.js, TypeScript, Express;
- PostgreSQL и Prisma ORM;
- OpenAPI 3.1 как внешний источник правды;
- модульный монолит с Ports and Adapters для интеграций;
- opaque bearer-сессии на сервере, RBAC и optimistic locking через `If-Match`;
- Vitest, Cucumber/Gherkin, Supertest и AJV для unit, integration, BDD и contract tests.

Redis намеренно не используется: сессии, идемпотентность, outbox и фоновые дедлайны устойчиво хранятся в PostgreSQL. Это уменьшает число компонентов для текущего объёма проекта. Решение зафиксировано в `docs/adr/0003-postgres-background-jobs.md`.

## Настройка

Требуются Node.js и PostgreSQL на `localhost:5432`.

```bash
cp .env.example .env
# Укажите локальный пароль PostgreSQL в DATABASE_URL внутри .env
npm install
npm run db:create
npm run db:migrate
npm run db:seed
```

Настоящие credentials не должны попадать в репозиторий. `.env` игнорируется Git, а `.env.example` содержит `CHANGE_ME`.

## Запуск

```bash
npm run dev       # development с watch
npm run build
npm run start     # запуск собранного dist
```

API доступен с префиксом `http://localhost:3000/api/v1`. Проверки готовности: `GET /health` и `GET /readiness`.

Демонстрационные учётные записи после seed:

| Роль | Логин | Пароль |
|---|---|---|
| оператор | `op.1` | `op2026` |
| менеджер | `m.1` | `mgr2026` |
| руководитель | `head` | `head2026` |
| администратор | `admin` | `admin2026` |

Пароли хранятся в PostgreSQL только как bcrypt-хеши.

## Контракты и документация

- публичный API: `openapi/autodrive.openapi.yaml`;
- fake-контракты: `openapi/external/`;
- SDD: `docs/SPEC.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/CONTRACT_RULES.md`, `docs/INTEGRATIONS.md`;
- ADR: `docs/adr/`;
- исполняемые бизнес-сценарии: `tests/bdd/features/`.

Деньги передаются строкой в UZS, даты — RFC 3339, основные идентификаторы — UUID. Изменяющие команды сделки требуют актуальный `If-Match`; критические повторяемые команды также требуют `Idempotency-Key`.

## Fake-интеграции

Ни один адаптер не выполняет сетевых запросов. Реализованы локальные banking, payments, e-signature, telephony, inventory и notifications adapters. Сценарий банка задаётся полем `scenario` в development/test или `FAKE_BANK_DEFAULT_SCENARIO`; поддерживаются `approved`, `declined`, `debt`, `manual_review`, `provider_error`, `timeout`, `delayed_approved`, `expired`. Webhook подписывается HMAC тестовым `FAKE_WEBHOOK_SECRET` и дедуплицируется по `(provider, eventId)`.

Development endpoints fake-интеграций недоступны при `NODE_ENV=production`.

## Команды

```bash
npm run db:create
npm run db:migrate
npm run db:seed
npm run db:reset       # разрушительная команда; вручную и только с осознанным разрешением
npm run openapi:lint
npm run test
npm run test:unit
npm run test:integration
npm run test:bdd
npm run test:contract
npm run smoke:api      # требует запущенный backend
npm run verify         # требует запущенный backend для последнего smoke-шага
```

Seed повторяемый: фиксированные сотрудники, каталог, 100 демонстрационных клиентов и 100 сделок создаются без дублирования. Тестовые данные, созданные API, намеренно не удаляются автоматически.

## Интеграция с frontend

Frontend выполняет через API вход, загрузку каталога и сделок, создание заявки
и все переходы воронки. Версия сделки передаётся через `If-Match`, для
повторяемых операций создаётся `Idempotency-Key`. Список периодически
обновляется, поэтому фоновые дедлайны backend появляются в интерфейсе без
перезагрузки страницы.

## Ограничения

Система рассчитана на один салон и часовой пояс `Asia/Tashkent`. Фоновые задания запускаются внутри одного backend-процесса и используют PostgreSQL как устойчивое хранилище; при горизонтальном масштабировании потребуется отдельный worker и блокировки/очередь.
