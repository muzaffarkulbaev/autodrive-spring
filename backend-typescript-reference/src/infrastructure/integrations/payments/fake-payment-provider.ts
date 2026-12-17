import { createHash } from 'node:crypto';
import type { PaymentProvider, PaymentResult, PaymentScenario } from '../../../modules/payments/ports/payment-provider.js';

export class FakePaymentProvider implements PaymentProvider {
  async create(input: { dealId: string; amount: string; scenario: PaymentScenario; idempotencyKey: string }): Promise<PaymentResult> {
    const externalPaymentId = `fake-pay-${createHash('sha256')
      .update(`${input.dealId}:${input.idempotencyKey}`).digest('hex').slice(0, 20)}`;
    const status = input.scenario === 'success' ? 'succeeded' : input.scenario;
    return { externalPaymentId, status };
  }
}
