import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  EXTERNAL_INTEGRATIONS_MODE: z.literal('mock').default('mock'),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(12),
  FAKE_BANK_DEFAULT_SCENARIO: z.enum([
    'approved', 'declined', 'debt', 'manual_review', 'provider_error',
    'timeout', 'delayed_approved', 'expired',
  ]).default('approved'),
  FAKE_BANK_RESPONSE_DELAY_MS: z.coerce.number().int().min(0).max(30_000).default(25),
  FAKE_WEBHOOK_SECRET: z.string().min(8),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
});

export type Env = z.infer<typeof schema>;
export const env: Env = schema.parse(process.env);

