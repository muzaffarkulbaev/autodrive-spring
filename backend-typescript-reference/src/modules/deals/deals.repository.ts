import type { Prisma, PrismaClient } from '@prisma/client';
import type { AuthUser } from '../auth/auth.service.js';
import type { DealQuery } from './deals.schemas.js';
import { dealInclude } from './deals.presenter.js';

export function visibleDealsWhere(actor: AuthUser): Prisma.DealWhereInput {
  if (actor.role === 'manager') return { managerId: actor.id };
  if (actor.role === 'operator') return { createdById: actor.id };
  return {};
}

export class DealsRepository {
  constructor(private readonly db: PrismaClient) {}

  async list(actor: AuthUser, query: DealQuery) {
    const tashkentOffsetMs = 5 * 60 * 60 * 1_000;
    const localToday = new Date(Date.now() + tashkentOffsetMs);
    localToday.setUTCHours(0, 0, 0, 0);
    const today = new Date(localToday.getTime() - tashkentOffsetMs);
    const and: Prisma.DealWhereInput[] = [visibleDealsWhere(actor)];
    if (query.stage) and.push({ stage: query.stage });
    if (query.subStage) and.push({ subStage: query.subStage });
    if (query.managerId) and.push({ managerId: query.managerId });
    if (query.archived !== undefined) and.push({ archivedAt: query.archived ? { not: null } : null });
    if (query.board) and.push({ OR: [{ archivedAt: null }, { stage: 'SOLD', soldAt: { gte: today } }] });
    if (query.search) and.push({ OR: [
          { client: { fullName: { contains: query.search, mode: 'insensitive' as const } } },
          { client: { normalizedPhone: { contains: query.search.replace(/\D/g, '') } } },
        ] });
    const where: Prisma.DealWhereInput = { AND: and };
    const orderBy: Prisma.DealOrderByWithRelationInput = query.sort === 'name'
      ? { client: { fullName: query.order } }
      : { [query.sort]: query.order };
    const [total, items] = await this.db.$transaction([
      this.db.deal.count({ where }),
      this.db.deal.findMany({
        where,
        include: dealInclude,
        orderBy,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return { total, items };
  }

  getVisible(actor: AuthUser, id: string) {
    return this.db.deal.findFirst({ where: { id, ...visibleDealsWhere(actor) }, include: dealInclude });
  }

  history(actor: AuthUser, id: string) {
    return this.db.dealEvent.findMany({
      where: { deal: { id, ...visibleDealsWhere(actor) } },
      orderBy: { occurredAt: 'asc' },
    });
  }
}
