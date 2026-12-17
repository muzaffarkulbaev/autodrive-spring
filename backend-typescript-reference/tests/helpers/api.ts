import request from 'supertest';
import { createApplication } from '../../src/app/create-app.js';

export const app = createApplication().app;
export const api = request(app);

export async function login(loginName = 'm.1', password = 'mgr2026') {
  const response = await api.post('/api/v1/auth/login').send({ login: loginName, password });
  if (response.status !== 200) throw new Error(`Login failed: ${response.status} ${JSON.stringify(response.body)}`);
  return response.body as { accessToken: string; user: { id: string; role: string } };
}

export const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function firstCatalogCar(token: string) {
  const response = await api.get('/api/v1/catalog/cars').set(authHeader(token));
  if (response.status !== 200) throw new Error('Catalog unavailable');
  return response.body[0] as {
    id: string;
    trims: Array<{ id: string; price: string }>;
    colors: Array<{ id: string }>;
  };
}

export async function createDeal(token: string, suffix = `${Date.now()}-${Math.random()}`) {
  const car = await firstCatalogCar(token);
  const response = await api
    .post('/api/v1/deals')
    .set(authHeader(token))
    .set('Idempotency-Key', `create-${suffix}`)
    .send({
      client: { fullName: `Test Client ${suffix}`, phone: '+998 90 777-77-77' },
      source: 'Телефон', interestedCarId: car.id, pinned: false,
    });
  if (response.status !== 201) throw new Error(`Create deal failed: ${response.status} ${JSON.stringify(response.body)}`);
  return { deal: response.body, car };
}

export async function dealAction(token: string, deal: { id: string; version: number }, action: string, body?: unknown, idempotencyKey?: string) {
  let call = api
    .post(`/api/v1/deals/${deal.id}/actions/${action}`)
    .set(authHeader(token))
    .set('If-Match', `"${deal.version}"`);
  if (idempotencyKey) call = call.set('Idempotency-Key', idempotencyKey);
  if (body !== undefined) call = call.send(body as object);
  return call;
}
