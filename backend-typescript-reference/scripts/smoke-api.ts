import { randomUUID } from 'node:crypto';

const base = process.env.API_URL ?? 'http://localhost:3000/api/v1';

async function request(path: string, init: RequestInit = {}) {
  const response = await fetch(`${base}${path}`, init);
  const body: any = response.status === 204 ? null : await response.json();
  if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${response.status} ${JSON.stringify(body)}`);
  return { response, body };
}

const login = await request('/auth/login', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ login: 'm.1', password: 'mgr2026' }),
});
const auth = { authorization: `Bearer ${login.body.accessToken}`, 'content-type': 'application/json' };
const catalog = (await request('/catalog/cars', { headers: auth })).body;
const car = catalog[0];
const trim = car.trims[0];
const color = car.colors[0];
const key = `smoke-${Date.now()}`;
const scheduleBase = Date.now() + (1_000 + (Number.parseInt(randomUUID().slice(0, 8), 16) % 1_000_000)) * 3_600_000;

let deal = (await request('/deals', {
  method: 'POST', headers: { ...auth, 'Idempotency-Key': `${key}-create` },
  body: JSON.stringify({
    client: { fullName: 'Smoke Test Client', phone: '+998 90 000-00-01' },
    source: 'Телефон', interestedCarId: car.id, pinned: false,
  }),
})).body;

async function action(name: string, body?: unknown, idempotencyKey?: string) {
  const result = await request(`/deals/${deal.id}/actions/${name}`, {
    method: 'POST',
    headers: { ...auth, 'If-Match': `"${deal.version}"`, ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  deal = result.body;
  return result.body;
}

await action('schedule-meeting', { at: new Date(scheduleBase).toISOString() });
await action('start-processing', { trimId: trim.id, colorId: color.id, price: trim.price });
await action('check-finance', { paymentType: 'credit', termMonths: 36, downPaymentPercent: 20, scenario: 'approved' }, `${key}-finance`);
await action('sign-contract', { method: 'salon', scenario: 'signed' }, `${key}-contract`);
await action('confirm-payment', { scenario: 'success' }, `${key}-payment`);
await action('advance-delivery');
await action('advance-delivery');
await action('advance-delivery');
await action('advance-delivery');
await action('schedule-handover', { at: new Date(scheduleBase + 2 * 3_600_000).toISOString() });
const beforeComplete = deal.version;
const completeKey = `${key}-handover`;
await action('complete-handover', { rating: { deal: 5, manager: 5, process: 4, comment: 'Smoke API' } }, completeKey);
if (deal.stage !== 'SOLD' || !deal.rating || deal.version <= beforeComplete) throw new Error('Full workflow did not finish');

const replay = await request(`/deals/${deal.id}/actions/complete-handover`, {
  method: 'POST',
  headers: { ...auth, 'If-Match': `"${beforeComplete}"`, 'Idempotency-Key': completeKey },
  body: JSON.stringify({ rating: { deal: 5, manager: 5, process: 4, comment: 'Smoke API' } }),
});
if (replay.body.id !== deal.id || replay.body.version !== deal.version) throw new Error('Idempotent replay mismatch');

process.stdout.write(`API smoke passed: ${deal.id}, version ${deal.version}, stage ${deal.stage}\n`);
