export type SignatureScenario = 'signed' | 'declined' | 'expired';

export interface SignatureProvider {
  create(input: { contractId: string; scenario: SignatureScenario }): Promise<{
    externalRequestId: string;
    status: SignatureScenario;
    fakeSignature: string | null;
    expiresAt: Date;
  }>;
  verify(contractId: string, signature: string): boolean;
}
