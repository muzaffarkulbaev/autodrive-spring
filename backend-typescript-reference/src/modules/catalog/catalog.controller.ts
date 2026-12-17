import type { RequestHandler } from 'express';
import { z } from 'zod';
import { parseQuery } from '../../shared/validation/validate.js';
import type { CatalogService } from './catalog.service.js';

const inventoryQuery = z.object({
  status: z.enum(['AVAILABLE', 'RESERVED', 'SOLD', 'SERVICE']).optional(),
  trimId: z.string().uuid().optional(),
});

export class CatalogController {
  constructor(private readonly service: CatalogService) {}
  cars: RequestHandler = async (_req, res) => res.json(await this.service.cars());
  inventory: RequestHandler = async (req, res) => {
    const query = parseQuery(inventoryQuery, req);
    res.json(await this.service.inventory(query.status, query.trimId));
  };
}

