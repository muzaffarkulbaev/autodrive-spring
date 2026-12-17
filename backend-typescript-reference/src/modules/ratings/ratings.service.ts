import type { PrismaClient } from '@prisma/client';
import { accessDenied } from '../../shared/errors/app-error.js';
import type { AuthUser } from '../auth/auth.service.js';

export class RatingsService {
  constructor(private readonly db: PrismaClient) {}

  async managers(actor: AuthUser) {
    if (actor.role === 'operator') throw accessDenied();
    const managers = await this.db.user.findMany({
      where: {
        active: true,
        role: { code: 'manager' },
        ...(actor.role === 'manager' ? { id: actor.id } : {}),
      },
      include: {
        managedDeals: { select: { closedAt: true, rating: true } },
      },
      orderBy: { fullName: 'asc' },
    });

    return managers.map((manager) => {
      const ratings = manager.managedDeals.flatMap((deal) => deal.rating ? [deal.rating] : []);
      const average = (field: 'dealScore' | 'managerScore' | 'processScore') =>
        ratings.length ? ratings.reduce((sum, rating) => sum + rating[field], 0) / ratings.length : 0;
      const byCriteria = { deal: average('dealScore'), manager: average('managerScore'), process: average('processScore') };
      return {
        managerId: manager.id,
        managerName: manager.fullName,
        count: ratings.length,
        overall: (byCriteria.deal + byCriteria.manager + byCriteria.process) / 3,
        byCriteria,
        activeLoad: manager.managedDeals.filter((deal) => !deal.closedAt).length,
      };
    });
  }
}

