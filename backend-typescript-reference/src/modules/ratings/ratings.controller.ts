import type { RequestHandler } from 'express';
import type { RatingsService } from './ratings.service.js';

export class RatingsController {
  constructor(private readonly service: RatingsService) {}
  managers: RequestHandler = async (req, res) => res.json(await this.service.managers(req.auth!.user));
}

