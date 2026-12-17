import type { PrismaClient } from '@prisma/client';
import { accessDenied } from '../../shared/errors/app-error.js';
import type { AuthUser } from '../auth/auth.service.js';

export class NotificationsService {
  constructor(private readonly db: PrismaClient) {}
  async list(actor: AuthUser) {
    if (actor.role !== 'admin') throw accessDenied();
    const rows = await this.db.notificationOutbox.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((row) => ({
      id: row.id,
      channel: row.channel,
      recipient: row.recipient,
      template: row.template,
      payload: row.payload,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}
