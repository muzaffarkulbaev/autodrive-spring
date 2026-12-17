import { createHmac, timingSafeEqual } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import { env } from '../../config/env.js';
import { AppError, notFound } from '../../shared/errors/app-error.js';
import type { IncomingCall } from '../telephony/ports/telephony-provider.js';
import { dealInclude, presentDeal } from '../deals/deals.presenter.js';

function validSignature(payload: unknown, received: string | undefined): boolean {
  if (!received) return false;
  const expected = createHmac('sha256', env.FAKE_WEBHOOK_SECRET).update(JSON.stringify(payload)).digest('hex');
  if (received.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}

export class DevIntegrationService {
  constructor(private readonly db: PrismaClient) {}

  async findIncomingCall(externalCallId: string) {
    const event = await this.db.externalEvent.findUnique({
      where: { provider_eventId: { provider: 'fake-telephony', eventId: externalCallId } },
    });
    if (!event?.correlationId) return null;
    const deal = await this.db.deal.findUnique({ where: { id: event.correlationId }, include: dealInclude });
    return deal ? presentDeal(deal) : null;
  }

  async recordIncomingCall(
    call: IncomingCall & { occurredAt: Date; provider: 'fake-telephony' },
    dealId: string,
    operatorId: string,
  ) {
    await this.db.externalEvent.upsert({
      where: { provider_eventId: { provider: call.provider, eventId: call.externalCallId } },
      update: {},
      create: {
        provider: call.provider,
        eventId: call.externalCallId,
        eventType: 'call.incoming',
        correlationId: dealId,
        signatureValid: true,
        status: 'PROCESSED',
        processedAt: new Date(),
        payload: { ...call, occurredAt: call.occurredAt.toISOString(), operatorId },
      },
    });
  }

  async bankWebhook(input: {
    eventId: string;
    externalApplicationId: string;
    status: 'approved' | 'declined' | 'manual_review' | 'expired' | 'cancelled' | 'provider_error';
    reasonCode?: string;
    occurredAt: string;
  }, signature?: string) {
    const signatureValid = validSignature(input, signature);
    if (!signatureValid) {
      await this.recordRejected('fake-bank', input.eventId, 'credit.decision', input);
      throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Неверная подпись fake webhook');
    }
    const duplicate = await this.db.externalEvent.findUnique({ where: { provider_eventId: { provider: 'fake-bank', eventId: input.eventId } } });
    if (duplicate && duplicate.status !== 'REJECTED') return { processed: false, duplicate: true };

    return this.db.$transaction(async (tx) => {
      const application = await tx.creditApplication.findUnique({
        where: { externalApplicationId: input.externalApplicationId },
        include: { deal: true },
      });
      if (!application) throw notFound('Кредитная заявка');
      if (!['pending', 'manual_review', 'provider_error'].includes(application.status)) {
        throw new AppError(409, 'CONFLICT', 'Кредитная заявка уже имеет окончательное решение');
      }
      if (application.deal.closedAt) throw new AppError(409, 'CONFLICT', 'Сделка уже завершена');

      const event = duplicate
        ? await tx.externalEvent.update({ where: { id: duplicate.id }, data: {
            correlationId: input.externalApplicationId, signatureValid: true, status: 'RECEIVED', payload: input,
          } })
        : await tx.externalEvent.create({ data: {
            provider: 'fake-bank', eventId: input.eventId, eventType: 'credit.decision',
            correlationId: input.externalApplicationId, signatureValid: true, status: 'RECEIVED', payload: input,
          } });
      await tx.creditApplication.update({ where: { id: application.id }, data: { status: input.status } });
      await tx.creditDecision.create({ data: {
        applicationId: application.id,
        status: input.status,
        reasonCode: input.reasonCode,
        decidedAt: new Date(input.occurredAt),
        raw: input,
      } });
      const approved = input.status === 'approved';
      const debt = input.status === 'declined' && input.reasonCode === 'OUTSTANDING_DEBT';
      await tx.deal.update({
        where: { id: application.dealId },
        data: {
          ...(approved ? { subStage: 'CONTRACT', debtDeadline: null } : {}),
          ...(debt ? { debtDeadline: new Date(Date.now() + 60_000) } : {}),
          version: { increment: 1 },
          events: { create: {
            type: 'BANK_WEBHOOK_RECEIVED',
            label: approved ? 'Финансирование одобрено' : `Решение банка: ${input.status}`,
            stage: 'PROCESS',
            subStage: approved ? 'CONTRACT' : 'FINANCE',
            metadata: { externalApplicationId: input.externalApplicationId, status: input.status },
          } },
        },
      });
      await tx.externalEvent.update({ where: { id: event.id }, data: { status: 'PROCESSED', processedAt: new Date() } });
      return { processed: true, duplicate: false };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async paymentWebhook(input: {
    eventId: string;
    externalPaymentId: string;
    status: 'succeeded' | 'declined' | 'cancelled';
    occurredAt: string;
  }, signature?: string) {
    if (!validSignature(input, signature)) {
      await this.recordRejected('fake-payments', input.eventId, 'payment.status', input);
      throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Неверная подпись fake webhook');
    }
    const duplicate = await this.db.externalEvent.findUnique({ where: { provider_eventId: { provider: 'fake-payments', eventId: input.eventId } } });
    if (duplicate && duplicate.status !== 'REJECTED') return { processed: false, duplicate: true };

    return this.db.$transaction(async (tx) => {
      const payment = await tx.paymentOperation.findUnique({ where: { externalPaymentId: input.externalPaymentId }, include: { deal: true } });
      if (!payment) throw notFound('Платёж');
      if (payment.deal.closedAt) throw new AppError(409, 'CONFLICT', 'Сделка уже завершена');
      const event = duplicate
        ? await tx.externalEvent.update({ where: { id: duplicate.id }, data: {
            correlationId: input.externalPaymentId, signatureValid: true, status: 'RECEIVED', payload: input,
          } })
        : await tx.externalEvent.create({ data: {
            provider: 'fake-payments', eventId: input.eventId, eventType: 'payment.status',
            correlationId: input.externalPaymentId, signatureValid: true, status: 'RECEIVED', payload: input,
          } });
      await tx.paymentOperation.update({ where: { id: payment.id }, data: { status: input.status, confirmedAt: input.status === 'succeeded' ? new Date(input.occurredAt) : null } });
      if (input.status === 'succeeded' && payment.deal.stage === 'PROCESS' && payment.deal.subStage === 'PAYMENT') {
        await tx.deal.update({ where: { id: payment.dealId }, data: {
          subStage: 'PREPARATION', deliveryStep: 'inspect', version: { increment: 1 },
          events: { create: { type: 'PAYMENT_WEBHOOK_RECEIVED', label: 'Оплата подтверждена', stage: 'PROCESS', subStage: 'PREPARATION', metadata: { externalPaymentId: input.externalPaymentId } } },
        } });
      }
      await tx.externalEvent.update({ where: { id: event.id }, data: { status: 'PROCESSED', processedAt: new Date() } });
      return { processed: true, duplicate: false };
    });
  }

  private async recordRejected(provider: string, eventId: string, eventType: string, payload: Prisma.InputJsonValue) {
    await this.db.externalEvent.upsert({
      where: { provider_eventId: { provider, eventId } },
      update: {},
      create: { provider, eventId, eventType, signatureValid: false, status: 'REJECTED', payload },
    });
  }
}
