import { z } from 'zod';

export const createClientSchema = z.object({
  fullName: z.string().trim().min(2).max(160),
  phone: z.string().trim().min(7).max(30),
  email: z.string().email().optional(),
  passport: z.string().trim().max(50).optional(),
  taxId: z.string().trim().max(50).optional(),
}).strict();

export const clientsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).optional(),
});

export type CreateClient = z.infer<typeof createClientSchema>;

