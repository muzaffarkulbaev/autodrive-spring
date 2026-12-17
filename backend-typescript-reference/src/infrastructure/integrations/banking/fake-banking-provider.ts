import { createHash } from 'node:crypto';
import { env } from '../../../config/env.js';
import type {
  CreditApplicationInput,
  CreditApplicationResult,
  CreditDecisionProvider,
} from '../../../modules/finance/ports/credit-decision-provider.js';

export class FakeProviderTimeoutError extends Error {}

export class FakeBankingProvider implements CreditDecisionProvider {
  private readonly decisions = new Map<string, CreditApplicationResult>();

  async submitApplication(input: CreditApplicationInput): Promise<CreditApplicationResult> {
    if (env.FAKE_BANK_RESPONSE_DELAY_MS) {
      await new Promise((resolve) => setTimeout(resolve, env.FAKE_BANK_RESPONSE_DELAY_MS));
    }
    if (input.scenario === 'timeout') throw new FakeProviderTimeoutError('Fake bank timeout');

    const externalApplicationId = `fake-bank-${createHash('sha256')
      .update(`${input.dealId}:${input.correlationId}`)
      .digest('hex').slice(0, 20)}`;
    const decidedAt = new Date();
    const base = {
      externalApplicationId,
      approvedAmount: null,
      annualRate: null,
      termMonths: input.termMonths ?? null,
      downPaymentPercent: input.downPaymentPercent ?? null,
      validUntil: null,
      decidedAt,
    };

    const result: CreditApplicationResult = (() => {
      switch (input.scenario) {
        case 'approved':
          return { ...base, status: 'approved', reasonCode: null, reason: null, approvedAmount: input.amount, annualRate: '18.0000', validUntil: new Date(decidedAt.getTime() + 7 * 86_400_000) };
        case 'debt':
          return { ...base, status: 'declined', reasonCode: 'OUTSTANDING_DEBT', reason: 'Непогашенная задолженность' };
        case 'declined':
          return { ...base, status: 'declined', reasonCode: 'SCORING_DECLINE', reason: 'Решение скоринговой модели' };
        case 'manual_review':
          return { ...base, status: 'manual_review', reasonCode: 'MANUAL_REVIEW', reason: 'Требуется ручная проверка' };
        case 'provider_error':
          return { ...base, status: 'provider_error', reasonCode: 'TEMPORARY_ERROR', reason: 'Временная ошибка провайдера' };
        case 'delayed_approved':
          return { ...base, status: 'pending', reasonCode: 'ASYNC_DECISION', reason: 'Решение будет доставлено webhook' };
        case 'expired':
          return { ...base, status: 'expired', reasonCode: 'DECISION_EXPIRED', reason: 'Срок решения истёк' };
        default:
          return { ...base, status: 'provider_error', reasonCode: 'UNSUPPORTED_SCENARIO', reason: 'Неизвестный сценарий' };
      }
    })();
    this.decisions.set(externalApplicationId, result);
    return result;
  }

  async getApplicationStatus(externalApplicationId: string): Promise<CreditApplicationResult> {
    const decision = this.decisions.get(externalApplicationId);
    if (!decision) throw new Error('Unknown fake application');
    return decision;
  }

  async cancelApplication(externalApplicationId: string): Promise<void> {
    const current = await this.getApplicationStatus(externalApplicationId);
    this.decisions.set(externalApplicationId, { ...current, status: 'cancelled', decidedAt: new Date() });
  }
}

