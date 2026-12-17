export type CreditScenario = 'approved' | 'declined' | 'debt' | 'manual_review' | 'provider_error' | 'timeout' | 'delayed_approved' | 'expired';
export type CreditDecisionStatus = 'draft' | 'pending' | 'approved' | 'declined' | 'manual_review' | 'expired' | 'cancelled' | 'provider_error';

export interface CreditApplicationInput {
  dealId: string;
  amount: string;
  paymentType: string;
  termMonths?: number;
  downPaymentPercent?: number;
  scenario: CreditScenario;
  correlationId: string;
}

export interface CreditApplicationResult {
  externalApplicationId: string;
  status: CreditDecisionStatus;
  reasonCode: string | null;
  reason: string | null;
  approvedAmount: string | null;
  annualRate: string | null;
  termMonths: number | null;
  downPaymentPercent: number | null;
  validUntil: Date | null;
  decidedAt: Date;
}

export interface CreditDecisionProvider {
  submitApplication(application: CreditApplicationInput): Promise<CreditApplicationResult>;
  getApplicationStatus(externalApplicationId: string): Promise<CreditApplicationResult>;
  cancelApplication?(externalApplicationId: string): Promise<void>;
}

