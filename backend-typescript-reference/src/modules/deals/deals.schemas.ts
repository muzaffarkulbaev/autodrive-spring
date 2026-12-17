import { z } from 'zod';
import { createClientSchema } from '../clients/clients.schemas.js';

const money = z.string().regex(/^[0-9]+$/);

export const createDealSchema = z.object({
  client: createClientSchema,
  source: z.enum(['Instagram', 'Telegram', 'Сайт', 'Телефон', 'Колл-центр']),
  interestedCarId: z.string().uuid(),
  pinned: z.boolean().default(false),
}).strict();

export const dealQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  stage: z.enum(['NEW', 'MEETING', 'TEST_DRIVE', 'PROCESS', 'SOLD', 'LOST']).optional(),
  subStage: z.enum(['FINANCE', 'CONTRACT', 'PAYMENT', 'PREPARATION', 'HANDOVER']).optional(),
  managerId: z.string().uuid().optional(),
  archived: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  board: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['createdAt', 'updatedAt', 'name', 'price', 'stage']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

export const scheduleSchema = z.object({ at: z.string().datetime({ offset: true }) }).strict();

export const bookTestDriveSchema = z.object({
  at: z.string().datetime({ offset: true }),
  carId: z.string().uuid(),
  trimId: z.string().uuid().optional(),
  inventoryVehicleId: z.string().uuid().optional(),
}).strict();

export const startProcessingSchema = z.object({
  trimId: z.string().uuid(),
  colorId: z.string().uuid(),
  inventoryVehicleId: z.string().uuid().optional(),
  price: money,
}).strict();

export const financeCheckSchema = z.object({
  paymentType: z.enum(['cash', 'card', 'credit', 'installment', 'leasing']),
  termMonths: z.number().int().min(1).max(120).optional(),
  downPaymentPercent: z.number().int().min(0).max(100).optional(),
  scenario: z.enum(['approved', 'declined', 'debt', 'manual_review', 'provider_error', 'timeout', 'delayed_approved', 'expired']).optional(),
}).strict();

export const signContractSchema = z.object({
  method: z.enum(['salon', 'fake_e_signature']),
  scenario: z.enum(['signed', 'declined', 'expired']).default('signed'),
}).strict();

export const paymentSchema = z.object({
  scenario: z.enum(['success', 'declined', 'pending', 'cancelled']).default('success'),
}).strict();

export const ratingSchema = z.object({
  deal: z.number().int().min(1).max(5),
  manager: z.number().int().min(1).max(5),
  process: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).optional(),
}).strict();

export const completeHandoverSchema = z.object({ rating: ratingSchema.optional() }).strict();

export const rejectDealSchema = z.object({
  reason: z.string().trim().min(2).max(200),
  comment: z.string().trim().max(2000).optional(),
}).strict();

export type CreateDealInput = z.infer<typeof createDealSchema>;
export type DealQuery = z.infer<typeof dealQuerySchema>;
export type FinanceCheckInput = z.infer<typeof financeCheckSchema>;
