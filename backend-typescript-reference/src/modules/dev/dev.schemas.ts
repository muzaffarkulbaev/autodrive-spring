import { z } from 'zod';

export const bankWebhookSchema = z.object({
  eventId: z.string().min(1).max(200),
  externalApplicationId: z.string().min(1).max(200),
  status: z.enum(['approved', 'declined', 'manual_review', 'expired', 'cancelled', 'provider_error']),
  reasonCode: z.string().max(100).optional(),
  occurredAt: z.string().datetime({ offset: true }),
}).strict();

export const paymentWebhookSchema = z.object({
  eventId: z.string().min(1).max(200),
  externalPaymentId: z.string().min(1).max(200),
  status: z.enum(['succeeded', 'declined', 'cancelled']),
  occurredAt: z.string().datetime({ offset: true }),
}).strict();

export const fakeCallSchema = z.object({
  externalCallId: z.string().min(1).max(100),
  phone: z.string().min(7).max(30),
  fullName: z.string().min(2).max(160),
  interestedCarId: z.string().uuid(),
}).strict();

