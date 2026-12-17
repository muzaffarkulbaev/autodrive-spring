import type { RequestHandler } from 'express';
import { parseBody, parseQuery, requireIdempotencyKey } from '../../shared/validation/validate.js';
import type { ClientsService } from './clients.service.js';
import { clientsQuerySchema, createClientSchema } from './clients.schemas.js';

export class ClientsController {
  constructor(private readonly service: ClientsService) {}
  list: RequestHandler = async (req, res) => {
    const query = parseQuery(clientsQuerySchema, req);
    res.json(await this.service.list(req.auth!.user, query.page, query.pageSize, query.search));
  };
  create: RequestHandler = async (req, res) => {
    res.status(201).json(await this.service.create(req.auth!.user, parseBody(createClientSchema, req), requireIdempotencyKey(req), req.requestId));
  };
  get: RequestHandler = async (req, res) => res.json(await this.service.get(req.auth!.user, String(req.params.clientId)));
}
