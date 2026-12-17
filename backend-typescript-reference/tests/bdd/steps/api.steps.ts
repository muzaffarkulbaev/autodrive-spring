import { createHash, createHmac, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { AfterAll, Given, Then, When, setDefaultTimeout } from '@cucumber/cucumber';
import request, { type Response } from 'supertest';
import { createApplication } from '../../../src/app/create-app.js';
import { prisma } from '../../../src/infrastructure/database/prisma.js';

setDefaultTimeout(30_000);

const api = request(createApplication().app);
const accounts: Record<string, [string, string]> = {
  'оператор': ['op.1', 'op2026'],
  'менеджер': ['m.1', 'mgr2026'],
  'руководитель': ['head', 'head2026'],
  'администратор': ['admin', 'admin2026'],
};

type Deal = { id: string; version: number; stage: string; subStage: string | null; source: string; archivedAt: string | null; rating?: { deal: number } | null };
type Car = { id: string; trims: Array<{ id: string; price: string }>; colors: Array<{ id: string }> };

let token = '';
let response: Response;
let deal: Deal & { managerId?: string; createdById?: string; debtDeadline?: string | null };
let staleDeal: Deal;
let car: Car;
const roleTokens: Record<string, string> = {};
let firstResult: unknown;
let firstId = '';
let bankKey = '';
let bankExternalId = '';
let paymentExternalId = '';
let webhookBody: Record<string, unknown>;

const auth = () => ({ Authorization: `Bearer ${token}` });
const future = () => new Date(Date.now() + (180 + Math.floor(Math.random() * 10_000)) * 3_600_000).toISOString();

async function loginAs(role: string) {
  const account = accounts[role];
  if (!account) throw new Error(`Неизвестная роль: ${role}`);
  if (roleTokens[role]) {
    token = roleTokens[role];
    response = await api.get('/api/v1/auth/me').set(auth());
  } else {
    response = await api.post('/api/v1/auth/login').send({ login: account[0], password: account[1] });
    token = response.body.accessToken;
    roleTokens[role] = token;
  }
}

async function createCurrentDeal() {
  const catalog = await api.get('/api/v1/catalog/cars').set(auth());
  car = catalog.body[0];
  response = await api.post('/api/v1/deals').set(auth()).set('Idempotency-Key', `bdd-create-${randomUUID()}`).send({
    client: { fullName: `BDD Клиент ${randomUUID()}`, phone: '+998 90 888-88-88' },
    source: 'Сайт', interestedCarId: car.id, pinned: false,
  });
  deal = response.body;
}

async function action(name: string, body?: unknown, idempotency: boolean | string = false, version = deal.version) {
  let call = api.post(`/api/v1/deals/${deal.id}/actions/${name}`).set(auth()).set('If-Match', `"${version}"`);
  if (idempotency) call = call.set('Idempotency-Key', typeof idempotency === 'string' ? idempotency : `bdd-${name}-${randomUUID()}`);
  response = body === undefined ? await call : await call.send(body as object);
  if (response.status >= 200 && response.status < 300 && response.body?.id === deal.id) deal = response.body;
  return response;
}

async function refreshDeal() {
  const result = await api.get(`/api/v1/deals/${deal.id}`).set(auth());
  if (result.status === 200) deal = result.body;
  return result;
}

Given('я вошёл как {string}', loginAs);
When('я вхожу как {string}', loginAs);
Given('я создал новую сделку', createCurrentDeal);
When('я создаю новую сделку', createCurrentDeal);
When('я вхожу как второй менеджер', async () => {
  response = await api.post('/api/v1/auth/login').send({ login: 'm.2', password: 'mgr2026' });
  token = response.body.accessToken;
});
When('я запрашиваю текущую сделку', async () => { response = await api.get(`/api/v1/deals/${deal.id}`).set(auth()); });
When('я запрашиваю список доступных сделок', async () => { response = await api.get('/api/v1/deals').query({ pageSize: 100 }).set(auth()); });

When('я запрашиваю список сделок без авторизации', async () => { response = await api.get('/api/v1/deals'); });
When('поступает фейковый входящий звонок', async () => {
  const catalog = await api.get('/api/v1/catalog/cars').set(auth());
  response = await api.post('/api/v1/dev/integrations/telephony/calls').set(auth()).set('Idempotency-Key', `bdd-call-${randomUUID()}`).send({
    externalCallId: `call-${randomUUID()}`, fullName: `Входящий ${randomUUID()}`, phone: '+998 90 999-99-99', interestedCarId: catalog.body[0].id,
  });
  deal = response.body;
});

When('я назначаю встречу для текущей сделки', async () => {
  staleDeal = { ...deal };
  await action('schedule-meeting', { at: future() });
});
When('я переношу текущую встречу', async () => { await action('schedule-meeting', { at: future() }); });
When('я назначаю встречу в прошлом', async () => { await action('schedule-meeting', { at: new Date(Date.now() - 60_000).toISOString() }); });
When('я бронирую тест-драйв для текущей сделки', async () => {
  const inventory = await api.get('/api/v1/catalog/inventory').set(auth());
  await action('book-test-drive', { at: future(), carId: car.id, inventoryVehicleId: inventory.body[0].id });
});
When('я завершаю тест-драйв', async () => { await action('complete-test-drive'); });
When('я повторяю действие со старой версией', async () => { await action('reject', { reason: 'Устаревшая вкладка' }, false, staleDeal.version); });
When('я подтверждаю оплату раньше финансирования', async () => { await action('confirm-payment', { scenario: 'success' }, true); });
When('я отказываюсь от текущей сделки', async () => { await action('reject', { reason: 'Отказ BDD' }); });

async function processing() {
  if (deal.stage === 'NEW') await action('schedule-meeting', { at: future() });
  await action('start-processing', { trimId: car.trims[0]!.id, colorId: car.colors[0]!.id, price: car.trims[0]!.price });
}

async function contractStage() {
  await processing();
  await action('check-finance', { paymentType: 'credit', scenario: 'approved' }, true);
}

async function paymentStage() {
  await contractStage();
  await action('sign-contract', { method: 'salon' }, true);
}

async function readyForHandover() {
  await paymentStage();
  await action('confirm-payment', { scenario: 'success' }, true);
  for (let index = 0; index < 4; index += 1) await action('advance-delivery');
}

async function remainingSale() {
  await processing();
  await action('check-finance', { paymentType: 'credit', scenario: 'approved' }, true);
  await action('sign-contract', { method: 'salon' }, true);
  await action('confirm-payment', { scenario: 'success' }, true);
  for (let index = 0; index < 4; index += 1) await action('advance-delivery');
  await action('schedule-handover', { at: future() });
  await action('complete-handover', { rating: { deal: 5, manager: 5, process: 5 } }, true);
}

When('я прохожу успешный путь продажи без тест-драйва', remainingSale);
When('я прохожу оставшийся успешный путь продажи', remainingSale);
When('я довожу сделку до финансирования', processing);
When('фейковый банк отвечает таймаутом', async () => { await action('check-finance', { paymentType: 'credit', scenario: 'timeout' }, true); });
When('я заново читаю текущую сделку', async () => {
  response = await api.get(`/api/v1/deals/${deal.id}`).set(auth());
  deal = response.body;
});
When('я запрашиваю рейтинг менеджеров', async () => { response = await api.get('/api/v1/ratings/managers').set(auth()); });
When('я запрашиваю аналитику', async () => {
  const to = new Date();
  const from = new Date(to.getTime() - 30 * 86_400_000);
  response = await api.get('/api/v1/analytics').query({ from: from.toISOString(), to: to.toISOString() }).set(auth());
});

When('я создаю конфликт двух встреч', async () => {
  const at = future();
  await action('schedule-meeting', { at });
  await createCurrentDeal();
  await action('schedule-meeting', { at });
});
When('я создаю конфликт двух тест-драйвов', async () => {
  const at = future();
  await action('schedule-meeting', { at: future() });
  await action('book-test-drive', { at, carId: car.id });
  await createCurrentDeal();
  await action('schedule-meeting', { at: future() });
  await action('book-test-drive', { at, carId: car.id });
});
When('я создаю конфликт двух выдач', async () => {
  const at = future();
  await readyForHandover();
  await action('schedule-handover', { at });
  await createCurrentDeal();
  await readyForHandover();
  await action('schedule-handover', { at });
});

Given('я создал новую сделку на этапе финансирования', async () => { await createCurrentDeal(); await processing(); });
Given('я создал сделку на этапе договора', async () => { await createCurrentDeal(); await contractStage(); });
Given('я создал сделку на этапе оплаты', async () => { await createCurrentDeal(); await paymentStage(); });
Given('текущая сделка подготовлена до этапа {string}', async (stage: string) => {
  if (stage === 'MEETING') await action('schedule-meeting', { at: future() });
  if (stage === 'PROCESS') await processing();
});
Given('я создал сделку готовую к выдаче', async () => { await createCurrentDeal(); await readyForHandover(); await action('schedule-handover', { at: future() }); });

When('fake bank использует сценарий {string}', async (scenario: string) => {
  bankKey = `bdd-bank-${randomUUID()}`;
  await action('check-finance', { paymentType: 'credit', scenario }, bankKey);
  await refreshDeal();
});
When('я дважды отправляю одинаковую финансовую проверку', async () => {
  bankKey = `bdd-bank-${randomUUID()}`;
  const version = deal.version;
  const first = await action('check-finance', { paymentType: 'credit', scenario: 'approved' }, bankKey, version);
  firstResult = first.body;
  await action('check-finance', { paymentType: 'credit', scenario: 'approved' }, bankKey, version);
});
When('я отправляю новую финансовую проверку', async () => {
  await action('check-finance', { paymentType: 'credit', scenario: 'approved' }, `bdd-bank-${randomUUID()}`);
});
When('я повторяю финансовую проверку после погашения', async () => {
  await action('retry-finance', { paymentType: 'credit', scenario: 'approved' }, `bdd-retry-${randomUUID()}`);
});
When('я передаю прямой статус одобрения вместо сценария', async () => {
  await action('check-finance', { paymentType: 'credit', status: 'approved' }, `bdd-bank-${randomUUID()}`);
});
When('fake bank создаёт отложенное решение', async () => {
  bankKey = `bdd-delayed-${randomUUID()}`;
  bankExternalId = `fake-bank-${createHash('sha256').update(`${deal.id}:${bankKey}`).digest('hex').slice(0, 20)}`;
  await action('check-finance', { paymentType: 'credit', scenario: 'delayed_approved' }, bankKey);
  await refreshDeal();
});

function signed(body: object) {
  return createHmac('sha256', process.env.FAKE_WEBHOOK_SECRET!).update(JSON.stringify(body)).digest('hex');
}

function bankEvent(status = 'approved') {
  return {
    eventId: `bdd-bank-event-${randomUUID()}`,
    externalApplicationId: bankExternalId,
    status,
    occurredAt: new Date().toISOString(),
  };
}

async function postBankWebhook(body: Record<string, unknown>, signature = signed(body), target = api) {
  response = await target.post('/api/v1/dev/integrations/banking/webhooks').set('X-Fake-Signature', signature).send(body);
}

When('новый экземпляр backend принимает подписанный webhook', async () => {
  webhookBody = bankEvent();
  const restartedApi = request(createApplication().app);
  await postBankWebhook(webhookBody, signed(webhookBody), restartedApi);
  await refreshDeal();
});
When('я дважды отправляю один подписанный банковский webhook', async () => {
  webhookBody = bankEvent();
  await postBankWebhook(webhookBody);
  await postBankWebhook(webhookBody);
});
When('я отправляю неизвестный банковский webhook с неверной подписью', async () => {
  bankExternalId = `unknown-${randomUUID()}`;
  webhookBody = bankEvent();
  await postBankWebhook(webhookBody, 'invalid-signature');
});
When('я отправляю подписанный webhook для неизвестной заявки', async () => {
  bankExternalId = `unknown-${randomUUID()}`;
  webhookBody = bankEvent();
  await postBankWebhook(webhookBody);
});
When('я завершаю банковскую заявку webhook-решением', async () => {
  webhookBody = bankEvent();
  await postBankWebhook(webhookBody);
  await refreshDeal();
});
When('я отправляю другое решение для завершённой заявки', async () => {
  webhookBody = bankEvent('declined');
  await postBankWebhook(webhookBody);
});

When('fake-платёж отклонён', async () => { await action('confirm-payment', { scenario: 'declined' }, `bdd-payment-${randomUUID()}`); });
When('fake-платёж остаётся в ожидании', async () => {
  const key = `bdd-payment-${randomUUID()}`;
  paymentExternalId = `fake-pay-${createHash('sha256').update(`${deal.id}:${key}`).digest('hex').slice(0, 20)}`;
  await action('confirm-payment', { scenario: 'pending' }, key);
});
When('я дважды отправляю успешный webhook оплаты', async () => {
  webhookBody = { eventId: `bdd-payment-event-${randomUUID()}`, externalPaymentId: paymentExternalId, status: 'succeeded', occurredAt: new Date().toISOString() };
  const post = async () => {
    response = await api.post('/api/v1/dev/integrations/payments/webhooks').set('X-Fake-Signature', signed(webhookBody)).send(webhookBody);
  };
  await post();
  await post();
  await refreshDeal();
});
When('договор подписан через fake e-signature', async () => { await action('sign-contract', { method: 'fake_e_signature', scenario: 'signed' }, true); });
When('я резервирую один VIN для двух сделок', async () => {
  const inventory = await api.get('/api/v1/catalog/inventory').query({ status: 'AVAILABLE' }).set(auth());
  const vehicle = inventory.body[0];
  await createCurrentDeal();
  await action('schedule-meeting', { at: future() });
  await action('start-processing', { trimId: vehicle.trimId, colorId: vehicle.colorId, inventoryVehicleId: vehicle.id, price: '100000000' });
  const reservedDeal = { ...deal };
  await createCurrentDeal();
  await action('schedule-meeting', { at: future() });
  const secondDeal = { ...deal };
  const conflict = await action('start-processing', { trimId: vehicle.trimId, colorId: vehicle.colorId, inventoryVehicleId: vehicle.id, price: '100000000' });
  deal = reservedDeal;
  await action('reject', { reason: 'Очистка BDD-резерва' });
  deal = secondDeal;
  response = conflict;
});
When('я запрашиваю журнал уведомлений', async () => { response = await api.get('/api/v1/notifications').set(auth()); });
When('я завершаю выдачу без оценки', async () => { await action('complete-handover', {}, true); });
When('я запрашиваю новые сделки с сортировкой по имени', async () => {
  response = await api.get('/api/v1/deals').query({ stage: 'NEW', sort: 'name', order: 'asc', pageSize: 100 }).set(auth());
});
When('я дважды отправляю один fake-входящий звонок', async () => {
  const catalog = await api.get('/api/v1/catalog/cars').set(auth());
  const body = { externalCallId: `bdd-call-${randomUUID()}`, fullName: 'Повторный звонок', phone: '+998 90 111-22-33', interestedCarId: catalog.body[0].id };
  const first = await api.post('/api/v1/dev/integrations/telephony/calls').set(auth()).set('Idempotency-Key', `call-${randomUUID()}`).send(body);
  firstId = first.body.id;
  response = await api.post('/api/v1/dev/integrations/telephony/calls').set(auth()).set('Idempotency-Key', `call-${randomUUID()}`).send(body);
});

Then('запрос завершается со статусом {int}', (status: number) => {
  if (response.status !== status) throw new Error(`Ожидался ${status}, получен ${response.status}: ${JSON.stringify(response.body)}`);
});
Then('в сессии указана роль {string}', (role: string) => {
  const actual = response.body.user?.role ?? response.body.role;
  if (actual !== role) throw new Error(`Получена роль ${actual}`);
});
Then('код ошибки равен {string}', (code: string) => {
  if (response.body.error?.code !== code) throw new Error(`Получен код ${response.body.error?.code}`);
});
Then('список содержит текущую сделку', () => {
  if (!response.body.items?.some((item: Deal) => item.id === deal.id)) throw new Error('Текущая сделка не найдена в списке');
});
Then('менеджер назначен автоматически', () => {
  if (!deal.managerId || deal.managerId === deal.createdById) throw new Error('Автоназначение менеджера не выполнено');
});
Then('создатель и менеджер сделки совпадают', () => {
  if (!deal.managerId || deal.managerId !== deal.createdById) throw new Error('Сделка менеджера назначена другому сотруднику');
});
Then('источник сделки равен {string}', (source: string) => {
  if (deal.source !== source) throw new Error(`Получен источник ${deal.source}`);
});
Then('сделка находится на этапе {string}', (stage: string) => {
  if (deal.stage !== stage) throw new Error(`Получен этап ${deal.stage}`);
});
Then('подэтап сделки равен {string}', (subStage: string) => {
  if (deal.subStage !== subStage) throw new Error(`Получен подэтап ${deal.subStage}`);
});
Then('сделка находится на подэтапе {string}', async (subStage: string) => {
  await refreshDeal();
  if (deal.subStage !== subStage) throw new Error(`Получен подэтап ${deal.subStage}`);
});
Then('сохранён результат банка {string}', async (expected: string) => {
  await refreshDeal();
  if (expected === 'DEBT') {
    if (!deal.debtDeadline) throw new Error('Срок погашения задолженности не сохранён');
  } else if (expected === 'manual_review') {
    if (response.body.status !== 'manual_review') throw new Error(`Получен статус ${response.body.status}`);
  } else if (deal.subStage !== expected) {
    throw new Error(`Получен подэтап ${deal.subStage}`);
  }
});
Then('оба ответа финансовой проверки совпадают', () => {
  if (!isDeepStrictEqual(firstResult, response.body)) {
    throw new Error(`Идемпотентный ответ изменился: first=${JSON.stringify(firstResult)} replay=${JSON.stringify(response.body)}`);
  }
});
Then('второй webhook помечен дубликатом', () => {
  if (response.body.duplicate !== true || response.body.processed !== false) throw new Error(`Webhook не распознан как дубль: ${JSON.stringify(response.body)}`);
});
Then('журнал содержит локальное уведомление текущей сделки', () => {
  if (!response.body.some((item: { payload?: { dealId?: string }; status?: string }) => item.payload?.dealId === deal.id && ['queued', 'sent_simulated'].includes(item.status ?? ''))) {
    throw new Error('Локальное уведомление сделки не найдено');
  }
});
Then('оба звонка возвращают одну сделку', () => {
  if (!firstId || response.body.id !== firstId) throw new Error('Повторный звонок создал вторую сделку');
});
Then('сделка архивирована', () => {
  if (!deal.archivedAt) throw new Error('У сделки нет archivedAt');
});
Then('у сделки сохранена оценка {int}', (score: number) => {
  if (deal.rating?.deal !== score) throw new Error(`Получена оценка ${deal.rating?.deal}`);
});
Then('у сделки отсутствует оценка', () => {
  if (deal.rating !== null) throw new Error('Оценка не должна быть создана');
});
Then('рейтинг текущего менеджера рассчитан', () => {
  const manager = response.body.find((item: { managerId: string }) => item.managerId === deal.managerId);
  if (!manager || manager.count < 1 || typeof manager.overall !== 'number') throw new Error('Рейтинг менеджера не рассчитан');
});
Then('выборка содержит только новые сделки в порядке имён', () => {
  const items = response.body.items as Array<Deal & { client: { fullName: string } }>;
  if (!items.every((item) => item.stage === 'NEW')) throw new Error('Фильтр по этапу не применён');
  const names = items.map((item) => item.client.fullName);
  const sorted = [...names].sort((a, b) => a.localeCompare(b));
  if (!isDeepStrictEqual(names, sorted)) throw new Error('Сортировка по имени не применена');
});
Then('ответ содержит список', () => {
  if (!Array.isArray(response.body) || response.body.length === 0) throw new Error('Ожидался непустой список');
});
Then('ответ содержит метрики', () => {
  if (!response.body || typeof response.body !== 'object' || Object.keys(response.body).length === 0) throw new Error('Метрики отсутствуют');
});

AfterAll(async () => { await prisma.$disconnect(); });
