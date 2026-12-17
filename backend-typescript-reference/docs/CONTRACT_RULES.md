# Правила контракта

`openapi/autodrive.openapi.yaml` — главный источник правды внешнего API.

1. Все публичные маршруты имеют operationId и версионированный префикс `/api/v1`.
2. Ни один route, status code или поле ответа не добавляется только в код.
3. После изменения baseline сначала меняется OpenAPI, затем SDD, BDD, миграции и реализация.
4. Contract tests сравнивают inventory Express routes с операциями OpenAPI.
5. Request DTO валидируются Zod; response schemas проверяются в contract tests.
6. Неизвестные поля request body отклоняются.
7. Ошибка всегда соответствует `ErrorResponse` и содержит `requestId`.
8. Списки используют `page`, `pageSize`, `total`, `items`; максимальный `pageSize` — 100.
9. Даты — RFC 3339 UTC, локальные календарные правила — `Asia/Tashkent`.
10. Деньги — decimal string UZS.
11. Команды сделки требуют `If-Match`; успешный ответ возвращает новую `version` и `ETag`.
12. Создание и внешние команды поддерживают `Idempotency-Key`; повтор с тем же телом возвращает сохранённый результат, с другим телом — `409 CONFLICT`.

## Модель ошибок

```json
{
  "error": {
    "code": "DEAL_TRANSITION_NOT_ALLOWED",
    "message": "Переход сделки недоступен",
    "details": {},
    "requestId": "019..."
  }
}
```

Стабильные коды перечислены в OpenAPI. Stack trace и внутренние сообщения БД наружу не возвращаются.

