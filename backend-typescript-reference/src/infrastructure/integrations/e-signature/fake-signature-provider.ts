import { createHash } from 'node:crypto';
import type { SignatureProvider, SignatureScenario } from '../../../modules/signatures/ports/signature-provider.js';

export class FakeSignatureProvider implements SignatureProvider {
  async create(input: { contractId: string; scenario: SignatureScenario }) {
    const externalRequestId = `fake-sign-${createHash('sha256').update(input.contractId).digest('hex').slice(0, 20)}`;
    return {
      externalRequestId,
      status: input.scenario,
      fakeSignature: input.scenario === 'signed'
        ? createHash('sha256').update(`AUTODRIVE:${input.contractId}`).digest('hex')
        : null,
      expiresAt: input.scenario === 'expired' ? new Date(Date.now() - 1_000) : new Date(Date.now() + 86_400_000),
    };
  }

  verify(contractId: string, signature: string): boolean {
    return signature === createHash('sha256').update(`AUTODRIVE:${contractId}`).digest('hex');
  }
}
