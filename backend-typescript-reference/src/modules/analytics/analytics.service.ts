import { Prisma, type PrismaClient } from '@prisma/client';
import type { AuthUser } from '../auth/auth.service.js';
import { visibleDealsWhere } from '../deals/deals.repository.js';

export class AnalyticsService {
  constructor(private readonly db: PrismaClient) {}

  async dashboard(actor: AuthUser) {
    const deals = await this.db.deal.findMany({ where: visibleDealsWhere(actor), include: { rating: true } });
    const active = deals.filter((deal) => !deal.closedAt).length;
    const sold = deals.filter((deal) => deal.stage === 'SOLD');
    const lost = deals.filter((deal) => deal.stage === 'LOST');
    const ratings = deals.flatMap((deal) => deal.rating ? [(deal.rating.dealScore + deal.rating.managerScore + deal.rating.processScore) / 3] : []);
    return {
      active,
      sold: sold.length,
      lost: lost.length,
      revenue: sold.reduce((sum, deal) => sum.add(deal.price ?? 0), new Prisma.Decimal(0)).toFixed(0),
      conversion: sold.length + lost.length ? sold.length / (sold.length + lost.length) : 0,
      rating: ratings.length ? ratings.reduce((sum, value) => sum + value, 0) / ratings.length : 0,
    };
  }

  async analytics(actor: AuthUser, from: Date, to: Date) {
    const visibility = visibleDealsWhere(actor);
    const [leadDeals, closedDeals] = await Promise.all([
      this.db.deal.findMany({ where: { ...visibility, createdAt: { gte: from, lte: to } } }),
      this.db.deal.findMany({ where: { ...visibility, closedAt: { gte: from, lte: to } } }),
    ]);
    const sold = closedDeals.filter((deal) => deal.stage === 'SOLD');
    const lost = closedDeals.filter((deal) => deal.stage === 'LOST');
    const countBy = (values: Array<string | null>) => values.reduce<Record<string, number>>((acc, value) => {
      const key = value ?? 'Не указано';
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {});
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      leads: leadDeals.length,
      sold: sold.length,
      lost: lost.length,
      revenue: sold.reduce((sum, deal) => sum.add(deal.price ?? 0), new Prisma.Decimal(0)).toFixed(0),
      conversion: sold.length + lost.length ? sold.length / (sold.length + lost.length) : 0,
      funnel: countBy(leadDeals.map((deal) => deal.subStage ?? deal.stage)),
      sources: countBy(leadDeals.map((deal) => deal.source)),
      lostReasons: countBy(lost.map((deal) => deal.lostReason)),
    };
  }
}
