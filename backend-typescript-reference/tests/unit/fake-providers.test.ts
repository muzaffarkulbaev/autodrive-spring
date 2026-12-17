import { describe, expect, it } from 'vitest';
import { FakeBankingProvider, FakeProviderTimeoutError } from '../../src/infrastructure/integrations/banking/fake-banking-provider.js';
import { FakePaymentProvider } from '../../src/infrastructure/integrations/payments/fake-payment-provider.js';
import { FakeSignatureProvider } from '../../src/infrastructure/integrations/e-signature/fake-signature-provider.js';

const application = {
  dealId: '00000000-0000-4000-8000-000000000001',
  amount: '100000000', paymentType: 'credit', scenario: 'approved' as const, correlationId: 'same-key',
};

describe('fake providers', () => {
  it('returns a deterministic bank id and controlled decision', async () => {
    const provider = new FakeBankingProvider();
    const first = await provider.submitApplication(application);
    const second = await provider.submitApplication(application);
    expect(first.externalApplicationId).toBe(second.externalApplicationId);
    expect(first.status).toBe('approved');
  });

  it('models timeout without a network request', async () => {
    const provider = new FakeBankingProvider();
    await expect(provider.submitApplication({ ...application, scenario: 'timeout' })).rejects.toBeInstanceOf(FakeProviderTimeoutError);
  });

  it('makes payment idempotency visible in the external id', async () => {
    const provider = new FakePaymentProvider();
    const one = await provider.create({ dealId: application.dealId, amount: application.amount, scenario: 'success', idempotencyKey: 'payment-key' });
    const two = await provider.create({ dealId: application.dealId, amount: application.amount, scenario: 'success', idempotencyKey: 'payment-key' });
    expect(one).toEqual(two);
    expect(one.status).toBe('succeeded');
  });

  it('creates and verifies only the fake signature', async () => {
    const provider = new FakeSignatureProvider();
    const result = await provider.create({ contractId: application.dealId, scenario: 'signed' });
    expect(result.fakeSignature).not.toBeNull();
    expect(provider.verify(application.dealId, result.fakeSignature!)).toBe(true);
  });
});

