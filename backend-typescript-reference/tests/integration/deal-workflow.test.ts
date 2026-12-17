import { describe, expect, it } from 'vitest';
import { api, authHeader, createDeal, dealAction, login } from '../helpers/api.js';

const futureSlot = (days: number) => new Date(Date.now() + days * 86_400_000 + Math.floor(Math.random() * 1_000_000) * 3_600_000).toISOString();

describe('deal workflow', () => {
  it('completes the successful path without test drive and stores rating', async () => {
    const session = await login();
    const suffix = `${Date.now()}-success`;
    const created = await createDeal(session.accessToken, suffix);
    let deal = created.deal;
    const action = async (name: string, body?: unknown, key?: string) => {
      const response = await dealAction(session.accessToken, deal, name, body, key);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      deal = response.body;
    };
    await action('schedule-meeting', { at: futureSlot(120) });
    await action('start-processing', { trimId: created.car.trims[0]!.id, colorId: created.car.colors[0]!.id, price: created.car.trims[0]!.price });
    await action('check-finance', { paymentType: 'credit', scenario: 'approved' }, `${suffix}-finance`);
    await action('sign-contract', { method: 'salon' }, `${suffix}-contract`);
    await action('confirm-payment', { scenario: 'success' }, `${suffix}-payment`);
    for (let index = 0; index < 4; index += 1) await action('advance-delivery');
    await action('schedule-handover', { at: futureSlot(121) });
    const versionBefore = deal.version;
    const handoverKey = `${suffix}-handover`;
    await action('complete-handover', { rating: { deal: 5, manager: 4, process: 5 } }, handoverKey);
    expect(deal.stage).toBe('SOLD');
    expect(deal.archivedAt).not.toBeNull();
    expect(deal.rating.manager).toBe(4);

    const replay = await api.post(`/api/v1/deals/${deal.id}/actions/complete-handover`)
      .set(authHeader(session.accessToken)).set('If-Match', `"${versionBefore}"`)
      .set('Idempotency-Key', handoverKey).send({ rating: { deal: 5, manager: 4, process: 5 } });
    expect(replay.status).toBe(200);
    expect(replay.body.version).toBe(deal.version);
  });

  it('rejects impossible and stale transitions', async () => {
    const session = await login();
    const { deal } = await createDeal(session.accessToken, `${Date.now()}-invalid`);
    const impossible = await dealAction(session.accessToken, deal, 'confirm-payment', { scenario: 'success' }, `invalid-${Date.now()}`);
    expect(impossible.status).toBe(409);
    expect(impossible.body.error.code).toBe('DEAL_TRANSITION_NOT_ALLOWED');
    const meeting = await dealAction(session.accessToken, deal, 'schedule-meeting', { at: futureSlot(122) });
    expect(meeting.status).toBe(200);
    const stale = await dealAction(session.accessToken, deal, 'reject', { reason: 'Старое окно' });
    expect(stale.status).toBe(412);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
  });

  it('rejects a past appointment and a manager time overlap', async () => {
    const session = await login();
    const first = await createDeal(session.accessToken, `${Date.now()}-slot-a`);
    const second = await createDeal(session.accessToken, `${Date.now()}-slot-b`);
    const past = await dealAction(session.accessToken, first.deal, 'schedule-meeting', { at: new Date(Date.now() - 60_000).toISOString() });
    expect(past.status).toBe(400);
    const at = futureSlot(123);
    const booked = await dealAction(session.accessToken, first.deal, 'schedule-meeting', { at });
    expect(booked.status).toBe(200);
    const conflict = await dealAction(session.accessToken, second.deal, 'schedule-meeting', { at });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('APPOINTMENT_SLOT_CONFLICT');
  });
});
