# Фейковые интеграции

## Общий принцип

Доменные сервисы зависят от портов. Все адаптеры локальны, не используют `fetch`, HTTP-клиенты, DNS или реальные credentials. Режим определяется `EXTERNAL_INTEGRATIONS_MODE=mock`; другое значение блокирует запуск.

## Banking

`CreditDecisionProvider` создаёт внешний id и детерминированно отвечает сценарием `approved`, `declined`, `debt`, `manual_review`, `provider_error`, `timeout` или `delayed_approved`. Сценарий задаётся в запросе только для development/test либо переменной `FAKE_BANK_DEFAULT_SCENARIO`. Все заявки и решения сохраняются.

Асинхронное решение приходит в локальный webhook. HMAC подпись вычисляется тестовым `FAKE_WEBHOOK_SECRET`. `(provider,eventId)` уникален, поэтому повторная доставка безопасна.

## Payments и signature

Fake providers создают локальные операции и поддерживают pending/success/declined/cancelled или pending/signed/declined/expired. Повторное подтверждение успешно и не создаёт вторую операцию.

## Telephony

Fake call event создаёт заявку оператора. `externalCallId` уникален. Номер и оператор сохраняются; повтор события возвращает ранее созданный результат.

## Inventory

Fake inventory читает локальные VIN. Резервирование выполняется транзакционно; один VIN нельзя зарезервировать двумя сделками. Освобождение проверяет владельца резерва.

## Notifications

Адаптер ничего не отправляет. Запись создаётся в `notification_outbox` со статусом `queued`, затем worker переводит её в `sent_simulated` или `failed_simulated`. Журнал доступен администратору.

## Замена на реальные адаптеры

Реализация порта заменяется через composition root. Публичные доменные сервисы и OpenAPI AutoDrive не меняются. Потребуются secrets manager, сетевые политики, сертификаты, production webhook verification, retry/DLQ, мониторинг SLA и юридическая проверка передачи персональных данных.

