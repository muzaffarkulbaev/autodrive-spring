import type { Prisma } from '@prisma/client';
import { presentClient } from '../clients/clients.service.js';

export const dealInclude = {
  client: true,
  rating: true,
  appointments: { orderBy: { createdAt: 'asc' } },
  events: { orderBy: { occurredAt: 'asc' } },
  contract: true,
} satisfies Prisma.DealInclude;

export type DealRecord = Prisma.DealGetPayload<{ include: typeof dealInclude }>;

export function presentDeal(deal: DealRecord) {
  return {
    id: deal.id,
    client: presentClient(deal.client),
    managerId: deal.managerId,
    createdById: deal.createdById,
    interestedCarId: deal.interestedCarId,
    trimId: deal.trimId,
    colorId: deal.colorId,
    inventoryVehicleId: deal.inventoryVehicleId,
    stage: deal.stage,
    subStage: deal.subStage,
    source: deal.source,
    price: deal.price?.toFixed(0) ?? null,
    paymentType: deal.paymentType,
    deliveryStep: deal.deliveryStep,
    debtDeadline: deal.debtDeadline?.toISOString() ?? null,
    lostReason: deal.lostReason,
    lostComment: deal.lostComment,
    pinned: deal.pinned,
    version: deal.version,
    closedAt: deal.closedAt?.toISOString() ?? null,
    soldAt: deal.soldAt?.toISOString() ?? null,
    archivedAt: deal.archivedAt?.toISOString() ?? null,
    createdAt: deal.createdAt.toISOString(),
    updatedAt: deal.updatedAt.toISOString(),
    appointments: deal.appointments.map((appointment) => ({
      id: appointment.id,
      kind: appointment.kind,
      status: appointment.status,
      startsAt: appointment.startsAt.toISOString(),
      endsAt: appointment.endsAt.toISOString(),
    })),
    history: deal.events.map(presentDealEvent),
    contract: deal.contract ? {
      number: deal.contract.number,
      method: deal.contract.method,
      signedAt: deal.contract.signedAt?.toISOString() ?? null,
    } : null,
    rating: deal.rating ? {
      id: deal.rating.id,
      deal: deal.rating.dealScore,
      manager: deal.rating.managerScore,
      process: deal.rating.processScore,
      comment: deal.rating.comment,
      createdAt: deal.rating.createdAt.toISOString(),
    } : null,
  };
}

export function presentDealEvent(event: {
  id: string;
  type: string;
  label: string;
  stage: import('@prisma/client').DealStage;
  subStage: import('@prisma/client').DealSubStage | null;
  metadata: import('@prisma/client').Prisma.JsonValue;
  occurredAt: Date;
}) {
  return {
    id: event.id,
    type: event.type,
    label: event.label,
    stage: event.stage,
    subStage: event.subStage,
    metadata: event.metadata,
    occurredAt: event.occurredAt.toISOString(),
  };
}
