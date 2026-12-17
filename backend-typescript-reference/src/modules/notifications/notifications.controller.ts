import type { RequestHandler } from 'express';
import type { NotificationsService } from './notifications.service.js';

export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}
  list: RequestHandler = async (req, res) => res.json(await this.service.list(req.auth!.user));
}

