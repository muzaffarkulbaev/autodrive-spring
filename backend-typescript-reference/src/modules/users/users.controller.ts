import type { RequestHandler } from 'express';
import { z } from 'zod';
import { parseQuery } from '../../shared/validation/validate.js';
import type { UsersService } from './users.service.js';

const querySchema = z.object({ role: z.enum(['operator', 'manager', 'head', 'admin']).optional() });

export class UsersController {
  constructor(private readonly service: UsersService) {}

  list: RequestHandler = async (req, res) => {
    const query = parseQuery(querySchema, req);
    res.json(await this.service.list(req.auth!.user, query.role));
  };
}

