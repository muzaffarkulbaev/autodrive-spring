import { describe, expect, it } from 'vitest';
import { api, authHeader, login } from '../helpers/api.js';

describe('authentication and role scope', () => {
  it.each([
    ['m.1', 'mgr2026', 'manager'],
    ['op.1', 'op2026', 'operator'],
    ['head', 'head2026', 'head'],
    ['admin', 'admin2026', 'admin'],
  ])('authenticates %s as %s', async (name, password, role) => {
    const session = await login(name, password);
    expect(session.user.role).toBe(role);
  });

  it('does not expose protected endpoints without a session', async () => {
    const response = await api.get('/api/v1/deals');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
  });

  it('limits manager and operator deal scopes while head sees the salon', async () => {
    const manager = await login('m.1', 'mgr2026');
    const operator = await login('op.1', 'op2026');
    const head = await login('head', 'head2026');
    const managerDeals = await api.get('/api/v1/deals?pageSize=100').set(authHeader(manager.accessToken));
    const operatorDeals = await api.get('/api/v1/deals?pageSize=100').set(authHeader(operator.accessToken));
    const allDeals = await api.get('/api/v1/deals?pageSize=100').set(authHeader(head.accessToken));
    expect(managerDeals.body.items.every((deal: { managerId: string }) => deal.managerId === manager.user.id)).toBe(true);
    expect(operatorDeals.body.items.every((deal: { createdById: string }) => deal.createdById === operator.user.id)).toBe(true);
    expect(allDeals.body.total).toBeGreaterThanOrEqual(managerDeals.body.total);
  });

  it('does not let an operator mutate a transferred deal', async () => {
    const operator = await login('op.1', 'op2026');
    const deals = await api.get('/api/v1/deals?pageSize=1').set(authHeader(operator.accessToken));
    const deal = deals.body.items[0];
    const response = await api.post(`/api/v1/deals/${deal.id}/actions/reject`)
      .set(authHeader(operator.accessToken)).set('If-Match', `"${deal.version}"`).send({ reason: 'Тестовый отказ' });
    expect(response.status).toBe(403);
  });
});

