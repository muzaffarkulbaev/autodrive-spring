import type { RequestHandler } from 'express';
import { z } from 'zod';
import { parseQuery } from '../../shared/validation/validate.js';
import type { AuditService } from './audit.service.js';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export class AuditController {
  constructor(private readonly service: AuditService) {}
  list: RequestHandler = async (req, res) => {
    const query = parseQuery(querySchema, req);
    res.json(await this.service.list(req.auth!.user, query.page, query.pageSize));
  };
}

