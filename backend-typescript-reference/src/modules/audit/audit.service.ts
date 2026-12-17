import type { PrismaClient } from '@prisma/client';
import { accessDenied } from '../../shared/errors/app-error.js';
import type { AuthUser } from '../auth/auth.service.js';

export class AuditService {
  constructor(private readonly db: PrismaClient) {}
  async list(actor: AuthUser, page: number, pageSize: number) {
    if (actor.role !== 'admin') throw accessDenied();
    const [total, rows] = await this.db.$transaction([
      this.db.auditLog.count(),
      this.db.auditLog.findMany({ skip: (page - 1) * pageSize, take: pageSize, orderBy: { createdAt: 'desc' } }),
    ]);
    return {
      page, pageSize, total,
      items: rows.map((row) => ({
        id: row.id,
        actorId: row.actorId,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        metadata: row.metadata,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }
}

