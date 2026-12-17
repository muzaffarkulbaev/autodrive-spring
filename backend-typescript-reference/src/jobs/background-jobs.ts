import type { PrismaClient } from '@prisma/client';
import { logger } from '../infrastructure/logging/logger.js';

export async function sweepExpiredDebt(db: PrismaClient): Promise<number> {
  const due = await db.deal.findMany({
    where: { closedAt: null, debtDeadline: { lte: new Date() } },
    select: { id: true, subStage: true },
    take: 100,
  });
  let changed = 0;
  for (const deal of due) {
    await db.$transaction(async (tx) => {
      const now = new Date();
      const updated = await tx.deal.updateMany({
        where: { id: deal.id, closedAt: null, debtDeadline: { lte: now } },
        data: {
          stage: 'LOST',
          closedAt: now,
          archivedAt: now,
          debtDeadline: null,
          lostReason: 'Отказ банка, задолженность не погашена',
          version: { increment: 1 },
        },
      });
      if (!updated.count) return;
      await tx.appointment.updateMany({ where: { dealId: deal.id, status: 'SCHEDULED' }, data: { status: 'CANCELLED' } });
      await tx.dealEvent.create({ data: {
        dealId: deal.id,
        type: 'DEBT_DEADLINE_EXPIRED',
        label: 'Отказ банка, задолженность не погашена',
        stage: 'LOST',
        subStage: deal.subStage,
      } });
      await tx.auditLog.create({ data: { action: 'DEBT_DEADLINE_EXPIRED', entityType: 'deal', entityId: deal.id, metadata: {} } });
      changed += 1;
    });
  }
  return changed;
}

export async function processFakeNotifications(db: PrismaClient): Promise<number> {
  const rows = await db.notificationOutbox.findMany({
    where: { status: 'queued', availableAt: { lte: new Date() } },
    orderBy: { createdAt: 'asc' },
    take: 50,
  });
  for (const row of rows) {
    await db.notificationOutbox.updateMany({
      where: { id: row.id, status: 'queued' },
      data: { status: 'sent_simulated', processedAt: new Date(), attempts: { increment: 1 } },
    });
  }
  return rows.length;
}

export function startBackgroundJobs(db: PrismaClient) {
  const run = async () => {
    try {
      const expired = await sweepExpiredDebt(db);
      const notifications = await processFakeNotifications(db);
      if (expired || notifications) logger.info({ expired, notifications }, 'Background jobs processed');
    } catch (error) {
      logger.error({ err: error }, 'Background job failed');
    }
  };
  void run();
  const timer = setInterval(() => void run(), 5_000);
  timer.unref();
  return () => clearInterval(timer);
}

