import type { RequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import { AppError } from '../../shared/errors/app-error.js';

export class SystemController {
  constructor(private readonly db: PrismaClient) {}
  health: RequestHandler = (_req, res) => res.json({ status: 'ok' });
  readiness: RequestHandler = async (_req, res) => {
    try {
      await this.db.$queryRaw`SELECT 1`;
      res.json({ status: 'ready' });
    } catch {
      throw new AppError(503, 'SERVICE_UNAVAILABLE', 'PostgreSQL недоступен');
    }
  };
}

