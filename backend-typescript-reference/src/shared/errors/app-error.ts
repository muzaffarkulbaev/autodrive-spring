export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'AUTHENTICATION_REQUIRED',
  'ACCESS_DENIED',
  'RESOURCE_NOT_FOUND',
  'CONFLICT',
  'DEAL_TRANSITION_NOT_ALLOWED',
  'APPOINTMENT_SLOT_CONFLICT',
  'CREDIT_APPLICATION_ALREADY_EXISTS',
  'BANK_PROVIDER_UNAVAILABLE',
  'BANK_DECISION_PENDING',
  'PAYMENT_ALREADY_CONFIRMED',
  'VEHICLE_ALREADY_RESERVED',
  'VERSION_CONFLICT',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFound = (resource: string) =>
  new AppError(404, 'RESOURCE_NOT_FOUND', `${resource} не найден`);

export const accessDenied = () =>
  new AppError(403, 'ACCESS_DENIED', 'Недостаточно прав для операции');

