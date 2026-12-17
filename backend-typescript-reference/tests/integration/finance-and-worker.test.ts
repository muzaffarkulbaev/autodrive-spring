import { describe, expect, it } from 'vitest';
import { prisma } from '../../src/infrastructure/database/prisma.js';
import { sweepExpiredDebt } from '../../src/jobs/background-jobs.js';
import { createDeal, dealAction, login } from '../helpers/api.js';

const futureSlot = (days: number) => new Date(Date.now() + days * 86_400_000 + Math.floor(Math.random() * 1_000_000) * 3_600_000).toISOString();

describe('finance and durable deadlines', () => {
  it('does not turn a provider timeout into a customer decline', async () => {
    const session = await login();
    const created = await createDeal(session.accessToken, `${Date.now()}-timeout`);
    let deal = created.deal;
    deal = (await dealAction(session.accessToken, deal, 'schedule-meeting', { at: futureSlot(130) })).body;
    deal = (await dealAction(session.accessToken, deal, 'start-processing', { trimId: created.car.trims[0]!.id, colorId: created.car.colors[0]!.id, price: created.car.trims[0]!.price })).body;
    const response = await dealAction(session.accessToken, deal, 'check-finance', { paymentType: 'credit', scenario: 'timeout' }, `timeout-${Date.now()}`);
    expect(response.status).toBe(503);
    const stored = await prisma.deal.findUniqueOrThrow({ where: { id: deal.id } });
    expect(stored.stage).toBe('PROCESS');
    expect(stored.closedAt).toBeNull();
  });

  it('closes expired debt on the server and records history', async () => {
    const session = await login();
    const created = await createDeal(session.accessToken, `${Date.now()}-debt`);
    let deal = created.deal;
    deal = (await dealAction(session.accessToken, deal, 'schedule-meeting', { at: futureSlot(131) })).body;
    deal = (await dealAction(session.accessToken, deal, 'start-processing', { trimId: created.car.trims[0]!.id, colorId: created.car.colors[0]!.id, price: created.car.trims[0]!.price })).body;
    deal = (await dealAction(session.accessToken, deal, 'check-finance', { paymentType: 'credit', scenario: 'debt' }, `debt-${Date.now()}`)).body;
    expect(deal.debtDeadline).not.toBeNull();
    await prisma.deal.update({ where: { id: deal.id }, data: { debtDeadline: new Date(Date.now() - 1_000) } });
    await sweepExpiredDebt(prisma);
    const closed = await prisma.deal.findUniqueOrThrow({ where: { id: deal.id }, include: { events: true } });
    expect(closed.stage).toBe('LOST');
    expect(closed.events.some((event) => event.type === 'DEBT_DEADLINE_EXPIRED')).toBe(true);
  });
});
