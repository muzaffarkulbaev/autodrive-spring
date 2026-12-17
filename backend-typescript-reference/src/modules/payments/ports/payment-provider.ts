export type PaymentScenario = 'success' | 'declined' | 'pending' | 'cancelled';

export interface PaymentResult {
  externalPaymentId: string;
  status: 'pending' | 'succeeded' | 'declined' | 'cancelled';
}

export interface PaymentProvider {
  create(input: { dealId: string; amount: string; scenario: PaymentScenario; idempotencyKey: string }): Promise<PaymentResult>;
}
