import type { RequestHandler } from 'express';
import { parseBody, requireIdempotencyKey } from '../../shared/validation/validate.js';
import type { DealsService } from '../deals/deals.service.js';
import type { TelephonyProvider } from '../telephony/ports/telephony-provider.js';
import type { DevIntegrationService } from './dev.service.js';
import { bankWebhookSchema, fakeCallSchema, paymentWebhookSchema } from './dev.schemas.js';

export class DevController {
  constructor(
    private readonly service: DevIntegrationService,
    private readonly deals: DealsService,
    private readonly telephony: TelephonyProvider,
  ) {}

  bankWebhook: RequestHandler = async (req, res) => {
    const body = parseBody(bankWebhookSchema, req);
    res.json(await this.service.bankWebhook(body, req.header('X-Fake-Signature')));
  };

  paymentWebhook: RequestHandler = async (req, res) => {
    const body = parseBody(paymentWebhookSchema, req);
    res.json(await this.service.paymentWebhook(body, req.header('X-Fake-Signature')));
  };

  incomingCall: RequestHandler = async (req, res) => {
    const body = parseBody(fakeCallSchema, req);
    requireIdempotencyKey(req);
    const existing = await this.service.findIncomingCall(body.externalCallId);
    if (existing) {
      res.setHeader('ETag', `"${existing.version}"`);
      res.status(201).json(existing);
      return;
    }
    const call = this.telephony.createEvent(body);
    const deal = await this.deals.create(req.auth!.user, {
      client: { fullName: call.fullName, phone: call.phone },
      source: 'Колл-центр',
      interestedCarId: call.interestedCarId,
      pinned: false,
    }, `fake-call:${call.externalCallId}`, req.requestId);
    await this.service.recordIncomingCall(call, deal.id, req.auth!.user.id);
    res.setHeader('ETag', `"${deal.version}"`);
    res.status(201).json(deal);
  };
}
