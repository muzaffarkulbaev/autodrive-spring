import type { RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors/app-error.js';
import { parseQuery } from '../../shared/validation/validate.js';
import type { AnalyticsService } from './analytics.service.js';

const querySchema = z.object({
  from: z.string().datetime({ offset: true }),
  to: z.string().datetime({ offset: true }),
});

export class AnalyticsController {
  constructor(private readonly service: AnalyticsService) {}
  dashboard: RequestHandler = async (req, res) => res.json(await this.service.dashboard(req.auth!.user));
  analytics: RequestHandler = async (req, res) => {
    const query = parseQuery(querySchema, req);
    const from = new Date(query.from);
    const to = new Date(query.to);
    if (from > to) throw new AppError(400, 'VALIDATION_ERROR', 'from должен быть раньше to');
    res.json(await this.service.analytics(req.auth!.user, from, to));
  };
}

