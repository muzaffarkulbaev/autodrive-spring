import { z } from 'zod';

export const loginSchema = z.object({
  login: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(200),
}).strict();

