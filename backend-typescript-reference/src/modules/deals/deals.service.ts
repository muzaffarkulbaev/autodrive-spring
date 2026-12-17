import { randomUUID } from 'node:crypto';
import { Prisma, type Deal, type PrismaClient } from '@prisma/client';
import { env } from '../../config/env.js';
import { FakeProviderTimeoutError } from '../../infrastructure/integrations/banking/fake-banking-provider.js';
import type { FakeBankingProvider } from '../../infrastructure/integrations/banking/fake-banking-provider.js';
import { AppError, accessDenied, notFound } from '../../shared/errors/app-error.js';
import { IdempotencyService } from '../../shared/idempotency.js';
import type { Transaction } from '../../shared/types/prisma.js';
import type { AuthUser } from '../auth/auth.service.js';
import { normalizePhone } from '../clients/clients.service.js';
import type { CreditScenario } from '../finance/ports/credit-decision-provider.js';
import type { InventoryProvider } from '../inventory/ports/inventory-provider.js';
import type { NotificationProvider } from '../notifications/ports/notification-provider.js';
import type { PaymentProvider } from '../payments/ports/payment-provider.js';
import type { SignatureProvider } from '../signatures/ports/signature-provider.js';
import { dealInclude, presentDeal, presentDealEvent, type DealRecord } from './deals.presenter.js';
import type { CreateDealInput, DealQuery, FinanceCheckInput } from './deals.schemas.js';
import { assertActive, assertStartProcessing, assertState } from './state-machine.js';
import { DealsRepository } from './deals.repository.js';

const HOUR = 3_600_000;
const DEBT_DEADLINE_MS = 60_000;
const DELIVERY_STEPS = ['inspect', 'clean', 'accessories', 'regdocs', 'ready'] as const;

type DealPatch = Prisma.DealUpdateManyMutationInput;

interface TransitionResult {
  patch: DealPatch;
  type: string;
  label: string;
  metadata?: Prisma.InputJsonValue;
  stage?: Deal['stage'];
  subStage?: Deal['subStage'];
  afterUpdate?: (tx: Transaction) => Promise<void>;
}

function ensureVisibleMutation(actor: AuthUser, deal: Deal, scheduling = false): void {
  if (actor.role === 'operator') throw accessDenied();
  if (actor.role === 'manager' && deal.managerId !== actor.id) throw accessDenied();
  if (scheduling && deal.managerId !== actor.id) throw accessDenied();
}

function ensureFuture(at: Date): void {
  if (Number.isNaN(at.getTime()) || at <= new Date()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Нельзя назначить запись в прошлом');
  }
}

export class DealsService {
  private readonly repository: DealsRepository;
  private readonly idempotency: IdempotencyService;

  constructor(
    private readonly db: PrismaClient,
    private readonly bank: FakeBankingProvider,
    private readonly payments: PaymentProvider,
    private readonly signatures: SignatureProvider,
    private readonly inventory: InventoryProvider,
    private readonly notifications: NotificationProvider,
  ) {
    this.repository = new DealsRepository(db);
    this.idempotency = new IdempotencyService(db);
  }

  async list(actor: AuthUser, query: DealQuery) {
    const result = await this.repository.list(actor, query);
    return { page: query.page, pageSize: query.pageSize, total: result.total, items: result.items.map(presentDeal) };
  }

  async get(actor: AuthUser, id: string) {
    const deal = await this.repository.getVisible(actor, id);
    if (!deal) throw notFound('Сделка');
    return presentDeal(deal);
  }

  async history(actor: AuthUser, id: string) {
    const deal = await this.repository.getVisible(actor, id);
    if (!deal) throw notFound('Сделка');
    return (await this.repository.history(actor, id)).map(presentDealEvent);
  }

  async create(actor: AuthUser, input: CreateDealInput, key: string, requestId: string) {
    if (!['operator', 'manager', 'admin'].includes(actor.role)) throw accessDenied();
    const result = await this.idempotency.execute({
      actorId: actor.id,
      operation: 'createDeal',
      key,
      payload: input,
      statusCode: 201,
      work: async (tx) => {
        const car = await tx.car.findUnique({ where: { id: input.interestedCarId } });
        if (!car || !car.active) throw notFound('Модель автомобиля');
        const managerId = actor.role === 'manager' ? actor.id : await this.nextManager(tx);
        const client = await tx.client.create({
          data: { ...input.client, normalizedPhone: normalizePhone(input.client.phone) },
        });
        const deal = await tx.deal.create({
          data: {
            clientId: client.id,
            managerId,
            createdById: actor.id,
            interestedCarId: car.id,
            source: input.source,
            pinned: input.pinned,
            events: {
              create: {
                type: 'DEAL_CREATED',
                label: actor.role === 'operator' ? 'Заявка принята оператором и передана менеджеру' : 'Заявка создана вручную',
                stage: 'NEW',
                actorId: actor.id,
                metadata: { managerId },
              },
            },
          },
          include: dealInclude,
        });
        await this.audit(tx, actor.id, 'DEAL_CREATED', 'deal', deal.id, requestId, { managerId });
        return presentDeal(deal);
      },
    });
    return result.value;
  }

  scheduleMeeting(actor: AuthUser, id: string, version: number, at: Date, requestId: string) {
    ensureFuture(at);
    return this.transition(actor, id, version, requestId, true, async (tx, deal) => {
      assertActive(deal);
      if (!['NEW', 'MEETING'].includes(deal.stage)) {
        throw new AppError(409, 'DEAL_TRANSITION_NOT_ALLOWED', 'Встречу можно назначить или перенести только до начала оформления');
      }
      await this.replaceAppointment(tx, deal, 'MEETING', at);
      await this.notifications.enqueue(tx, 'sms_simulated', deal.client.phone, 'meeting_scheduled', { dealId: deal.id, at: at.toISOString() });
      return { patch: { stage: 'MEETING' }, type: 'MEETING_SCHEDULED', label: 'Назначена встреча', stage: 'MEETING' };
    });
  }

  bookTestDrive(actor: AuthUser, id: string, version: number, input: { at: Date; carId: string; trimId?: string; inventoryVehicleId?: string }, requestId: string) {
    ensureFuture(input.at);
    return this.transition(actor, id, version, requestId, true, async (tx, deal) => {
      assertState(deal, 'MEETING');
      const car = await tx.car.findUnique({ where: { id: input.carId } });
      if (!car) throw notFound('Модель автомобиля');
      await this.completeActiveAppointment(tx, deal.id, 'MEETING');
      await this.replaceAppointment(tx, deal, 'TEST_DRIVE', input.at, input.inventoryVehicleId);
      return {
        patch: { stage: 'TEST_DRIVE', interestedCarId: input.carId, trimId: input.trimId ?? null },
        type: 'TEST_DRIVE_BOOKED',
        label: 'Записан на тест-драйв',
        stage: 'TEST_DRIVE',
        metadata: { carId: input.carId, trimId: input.trimId ?? null },
      };
    });
  }

  completeTestDrive(actor: AuthUser, id: string, version: number, requestId: string) {
    return this.transition(actor, id, version, requestId, false, async (tx, deal) => {
      assertState(deal, 'TEST_DRIVE');
      const changed = await tx.appointment.updateMany({
        where: { dealId: deal.id, kind: 'TEST_DRIVE', status: 'SCHEDULED' },
        data: { status: 'COMPLETED' },
      });
      if (!changed.count) throw new AppError(409, 'DEAL_TRANSITION_NOT_ALLOWED', 'Активный тест-драйв не найден');
      return { patch: {}, type: 'TEST_DRIVE_COMPLETED', label: 'Тест-драйв проведён', stage: 'TEST_DRIVE' };
    });
  }

  startProcessing(actor: AuthUser, id: string, version: number, input: { trimId: string; colorId: string; inventoryVehicleId?: string; price: string }, requestId: string) {
    return this.transition(actor, id, version, requestId, false, async (tx, deal) => {
      assertStartProcessing(deal);
      if (deal.stage === 'TEST_DRIVE') {
        const appointment = await tx.appointment.findFirst({ where: { dealId: deal.id, kind: 'TEST_DRIVE' }, orderBy: { startsAt: 'desc' } });
        if (appointment?.status !== 'COMPLETED') throw new AppError(409, 'DEAL_TRANSITION_NOT_ALLOWED', 'Сначала завершите тест-драйв');
      }
      const trim = await tx.trim.findUnique({ where: { id: input.trimId }, include: { car: true } });
      if (!trim) throw notFound('Комплектация');
      const color = await tx.carColor.findUnique({ where: { carId_colorId: { carId: trim.carId, colorId: input.colorId } } });
      if (!color) throw new AppError(400, 'VALIDATION_ERROR', 'Цвет недоступен для выбранной модели');
      if (input.inventoryVehicleId) await this.inventory.reserve(tx, input.inventoryVehicleId, deal.id);
      await this.completeActiveAppointment(tx, deal.id);
      return {
        patch: {
          stage: 'PROCESS',
          subStage: 'FINANCE',
          trimId: trim.id,
          colorId: input.colorId,
          interestedCarId: trim.carId,
          inventoryVehicleId: input.inventoryVehicleId ?? null,
          price: new Prisma.Decimal(input.price),
        },
        type: 'PROCESSING_STARTED',
        label: `Выбран автомобиль: ${trim.car.model} · ${trim.name}`,
        stage: 'PROCESS',
        subStage: 'FINANCE',
      };
    });
  }

  async checkFinance(actor: AuthUser, id: string, version: number, input: FinanceCheckInput, key: string, requestId: string, retry = false) {
    const scenario: CreditScenario = input.scenario ?? (retry ? 'approved' : env.FAKE_BANK_DEFAULT_SCENARIO);
    const executed = await this.idempotency.execute({
      actorId: actor.id,
      operation: retry ? `retryFinance:${id}` : `checkFinance:${id}`,
      key,
      payload: input,
      statusCode: 200,
      work: async (tx) => {
        const deal = await tx.deal.findUnique({ where: { id }, include: dealInclude });
        if (!deal) throw notFound('Сделка');
        ensureVisibleMutation(actor, deal);
        assertState(deal, 'PROCESS', 'FINANCE');
        if (deal.version !== version) throw this.versionConflict(deal.version);
        if (!retry) {
          const activeApplication = await tx.creditApplication.findFirst({
            where: { dealId: id, status: { in: ['draft', 'pending', 'manual_review'] } },
            select: { id: true },
          });
          if (activeApplication) {
            throw new AppError(409, 'CREDIT_APPLICATION_ALREADY_EXISTS', 'Для сделки уже существует активная кредитная заявка');
          }
        }
        if (retry && (!deal.debtDeadline || deal.debtDeadline <= new Date())) {
          throw new AppError(409, 'DEAL_TRANSITION_NOT_ALLOWED', 'Повторная проверка доступна только до истечения срока задолженности');
        }

        let decision;
        try {
          decision = await this.bank.submitApplication({
            dealId: deal.id,
            amount: deal.price?.toFixed(0) ?? '0',
            paymentType: input.paymentType,
            termMonths: input.termMonths,
            downPaymentPercent: input.downPaymentPercent,
            scenario,
            correlationId: key,
          });
        } catch (error) {
          if (!(error instanceof FakeProviderTimeoutError)) throw error;
          decision = {
            externalApplicationId: `fake-timeout-${randomUUID()}`,
            status: 'provider_error' as const,
            reasonCode: 'TIMEOUT', reason: 'Истекло время ожидания fake provider',
            approvedAmount: null, annualRate: null, termMonths: input.termMonths ?? null,
            downPaymentPercent: input.downPaymentPercent ?? null, validUntil: null, decidedAt: new Date(),
          };
        }

        const previous = retry ? await tx.creditApplication.findFirst({ where: { dealId: id }, orderBy: { createdAt: 'desc' } }) : null;
        const application = await tx.creditApplication.create({
          data: {
            dealId: deal.id,
            previousApplicationId: previous?.id,
            externalApplicationId: decision.externalApplicationId,
            idempotencyKey: key,
            status: decision.status,
            scenario,
            paymentType: input.paymentType,
            requestedAmount: deal.price ?? new Prisma.Decimal(0),
            termMonths: input.termMonths,
            downPaymentPercent: input.downPaymentPercent,
            expiresAt: decision.validUntil,
            decisions: { create: {
              status: decision.status,
              reasonCode: decision.reasonCode,
              reason: decision.reason,
              approvedAmount: decision.approvedAmount ? new Prisma.Decimal(decision.approvedAmount) : null,
              annualRate: decision.annualRate ? new Prisma.Decimal(decision.annualRate) : null,
              termMonths: decision.termMonths,
              downPaymentPercent: decision.downPaymentPercent,
              validUntil: decision.validUntil,
              decidedAt: decision.decidedAt,
              raw: JSON.parse(JSON.stringify(decision)),
            } },
          },
        });

        let patch: DealPatch = { paymentType: input.paymentType };
        let label = `Финансовая проверка: ${decision.status}`;
        if (decision.status === 'approved') {
          patch = { ...patch, subStage: 'CONTRACT', debtDeadline: null };
          label = 'Финансирование одобрено';
        } else if (decision.status === 'declined' && decision.reasonCode === 'OUTSTANDING_DEBT') {
          patch = { ...patch, debtDeadline: new Date(Date.now() + DEBT_DEADLINE_MS) };
          label = 'Отказ банка: непогашенная задолженность';
        }

        const updated = await this.updateDeal(tx, deal, version, patch, actor.id, requestId, {
          type: 'FINANCE_CHECKED', label, stage: 'PROCESS', subStage: patch.subStage === 'CONTRACT' ? 'CONTRACT' : 'FINANCE',
          metadata: { applicationId: application.id, status: decision.status, reasonCode: decision.reasonCode },
        });
        return { applicationId: application.id, status: decision.status, deal: presentDeal(updated) };
      },
    });

    const body = executed.value;
    if (body.status === 'provider_error') throw new AppError(503, 'BANK_PROVIDER_UNAVAILABLE', 'Fake bank временно недоступен', { applicationId: body.applicationId });
    if (body.status === 'expired') throw new AppError(409, 'DEAL_TRANSITION_NOT_ALLOWED', 'Срок решения fake bank истёк', { applicationId: body.applicationId });
    return { statusCode: ['pending', 'manual_review'].includes(body.status) ? 202 : 200, body: body.status === 'approved' || body.status === 'declined' ? body.deal : body };
  }

  signContract(actor: AuthUser, id: string, version: number, input: { method: 'salon' | 'fake_e_signature'; scenario: 'signed' | 'declined' | 'expired' }, key: string, requestId: string) {
    return this.idempotentTransition(actor, id, version, key, `signContract:${id}`, input, requestId, false, async (tx, deal) => {
      assertState(deal, 'PROCESS', 'CONTRACT');
      const sequence = await tx.$queryRaw<Array<{ value: bigint }>>`SELECT nextval('autodrive_contract_seq') AS value`;
      const value = sequence[0]?.value;
      if (value === undefined) throw new AppError(500, 'SERVICE_UNAVAILABLE', 'Не удалось сформировать номер договора');
      const number = `AD-${new Date().getFullYear()}-${String(value).padStart(6, '0')}`;
      const contract = await tx.contract.create({ data: { dealId: deal.id, number, method: input.method } });
      if (input.method === 'fake_e_signature') {
        const result = await this.signatures.create({ contractId: contract.id, scenario: input.scenario });
        await tx.signatureRequest.create({ data: {
          contractId: contract.id,
          externalRequestId: result.externalRequestId,
          status: result.status,
          fakeSignature: result.fakeSignature,
          expiresAt: result.expiresAt,
        } });
        if (result.status !== 'signed') {
          throw new AppError(409, 'CONFLICT', `Fake-подпись: ${result.status}`);
        }
      }
      await tx.contract.update({ where: { id: contract.id }, data: { signedAt: new Date() } });
      return { patch: { subStage: 'PAYMENT' }, type: 'CONTRACT_SIGNED', label: `Договор ${number} подписан`, stage: 'PROCESS', subStage: 'PAYMENT', metadata: { number, method: input.method } };
    });
  }

  async confirmPayment(actor: AuthUser, id: string, version: number, scenario: 'success' | 'declined' | 'pending' | 'cancelled', key: string, requestId: string) {
    const executed = await this.idempotency.execute({
      actorId: actor.id,
      operation: `confirmPayment:${id}`,
      key,
      payload: { scenario },
      statusCode: 200,
      work: async (tx) => {
        const deal = await tx.deal.findUnique({ where: { id }, include: dealInclude });
        if (!deal) throw notFound('Сделка');
        ensureVisibleMutation(actor, deal);
        assertState(deal, 'PROCESS', 'PAYMENT');
        if (deal.version !== version) throw this.versionConflict(deal.version);
        const result = await this.payments.create({ dealId: deal.id, amount: deal.price?.toFixed(0) ?? '0', scenario, idempotencyKey: key });
        const operation = await tx.paymentOperation.create({ data: {
          dealId: deal.id,
          externalPaymentId: result.externalPaymentId,
          idempotencyKey: key,
          status: result.status,
          amount: deal.price ?? new Prisma.Decimal(0),
          scenario,
          confirmedAt: result.status === 'succeeded' ? new Date() : null,
        } });
        if (result.status !== 'succeeded') {
          return { status: result.status, operation: { id: operation.id, status: operation.status, amount: operation.amount.toFixed(0) } };
        }
        const updated = await this.updateDeal(tx, deal, version, { subStage: 'PREPARATION', deliveryStep: 'inspect' }, actor.id, requestId, {
          type: 'PAYMENT_CONFIRMED', label: 'Оплата подтверждена', stage: 'PROCESS', subStage: 'PREPARATION', metadata: { paymentOperationId: operation.id },
        });
        return { status: 'succeeded' as const, deal: presentDeal(updated) };
      },
    });
    if (executed.value.status === 'pending') return { statusCode: 202, body: executed.value.operation };
    if (executed.value.status !== 'succeeded') {
      throw new AppError(409, 'CONFLICT', `Fake-платёж: ${executed.value.status}`, { operationId: executed.value.operation.id });
    }
    return { statusCode: 200, body: executed.value.deal };
  }

  advanceDelivery(actor: AuthUser, id: string, version: number, requestId: string) {
    return this.transition(actor, id, version, requestId, false, async (_tx, deal) => {
      assertState(deal, 'PROCESS', 'PREPARATION');
      const index = DELIVERY_STEPS.indexOf((deal.deliveryStep ?? 'inspect') as typeof DELIVERY_STEPS[number]);
      const next = DELIVERY_STEPS[Math.min(index + 1, DELIVERY_STEPS.length - 1)]!;
      return { patch: { deliveryStep: next }, type: 'DELIVERY_ADVANCED', label: next === 'ready' ? 'Автомобиль готов к выдаче' : `Подготовка: ${next}`, stage: 'PROCESS', subStage: 'PREPARATION', metadata: { deliveryStep: next } };
    });
  }

  scheduleHandover(actor: AuthUser, id: string, version: number, at: Date, requestId: string) {
    ensureFuture(at);
    return this.transition(actor, id, version, requestId, true, async (tx, deal) => {
      assertState(deal, 'PROCESS', 'PREPARATION');
      if (deal.deliveryStep !== 'ready') throw new AppError(409, 'DEAL_TRANSITION_NOT_ALLOWED', 'Автомобиль ещё не готов к выдаче');
      await this.replaceAppointment(tx, deal, 'HANDOVER', at, deal.inventoryVehicleId ?? undefined);
      return { patch: { subStage: 'HANDOVER' }, type: 'HANDOVER_SCHEDULED', label: 'Назначена выдача', stage: 'PROCESS', subStage: 'HANDOVER' };
    });
  }

  completeHandover(actor: AuthUser, id: string, version: number, rating: { deal: number; manager: number; process: number; comment?: string } | undefined, key: string, requestId: string) {
    return this.idempotentTransition(actor, id, version, key, `completeHandover:${id}`, { rating }, requestId, false, async (tx, deal) => {
      assertState(deal, 'PROCESS', 'HANDOVER');
      const now = new Date();
      await this.completeActiveAppointment(tx, deal.id, 'HANDOVER');
      if (rating) await tx.rating.create({ data: { dealId: deal.id, dealScore: rating.deal, managerScore: rating.manager, processScore: rating.process, comment: rating.comment } });
      if (deal.inventoryVehicleId) await tx.inventoryVehicle.update({ where: { id: deal.inventoryVehicleId }, data: { status: 'SOLD' } });
      return { patch: { stage: 'SOLD', subStage: null, closedAt: now, soldAt: now, archivedAt: now, debtDeadline: null }, type: 'DEAL_SOLD', label: rating ? 'Автомобиль выдан, отзыв сохранён' : 'Автомобиль выдан', stage: 'SOLD', subStage: null };
    });
  }

  reject(actor: AuthUser, id: string, version: number, input: { reason: string; comment?: string }, requestId: string) {
    return this.transition(actor, id, version, requestId, false, async (tx, deal) => {
      assertActive(deal);
      const now = new Date();
      await tx.appointment.updateMany({ where: { dealId: deal.id, status: 'SCHEDULED' }, data: { status: 'CANCELLED' } });
      if (deal.inventoryVehicleId) await this.inventory.release(tx, deal.inventoryVehicleId, deal.id);
      return { patch: { stage: 'LOST', closedAt: now, archivedAt: now, debtDeadline: null, lostReason: input.reason, lostComment: input.comment, inventoryVehicleId: null }, type: 'DEAL_REJECTED', label: `Отказ: ${input.reason}`, stage: 'LOST', subStage: deal.subStage, metadata: { comment: input.comment ?? null } };
    });
  }

  private async transition(
    actor: AuthUser,
    id: string,
    version: number,
    requestId: string,
    scheduling: boolean,
    command: (tx: Transaction, deal: DealRecord) => Promise<TransitionResult>,
  ) {
    return this.db.$transaction(
      (tx) => this.transitionInTransaction(tx, actor, id, version, requestId, scheduling, command),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  private async idempotentTransition(
    actor: AuthUser,
    id: string,
    version: number,
    key: string,
    operation: string,
    payload: unknown,
    requestId: string,
    scheduling: boolean,
    command: (tx: Transaction, deal: DealRecord) => Promise<TransitionResult>,
  ) {
    const result = await this.idempotency.execute({
      actorId: actor.id,
      operation,
      key,
      payload,
      statusCode: 200,
      work: (tx) => this.transitionInTransaction(tx, actor, id, version, requestId, scheduling, command),
    });
    return result.value;
  }

  private async transitionInTransaction(
    tx: Transaction,
    actor: AuthUser,
    id: string,
    version: number,
    requestId: string,
    scheduling: boolean,
    command: (tx: Transaction, deal: DealRecord) => Promise<TransitionResult>,
  ) {
    const deal = await tx.deal.findUnique({ where: { id }, include: dealInclude });
    if (!deal) throw notFound('Сделка');
    ensureVisibleMutation(actor, deal, scheduling);
    if (deal.version !== version) throw this.versionConflict(deal.version);
    const result = await command(tx, deal);
    return presentDeal(await this.updateDeal(tx, deal, version, result.patch, actor.id, requestId, result));
  }

  private async updateDeal(
    tx: Transaction,
    deal: DealRecord,
    version: number,
    patch: DealPatch,
    actorId: string,
    requestId: string,
    event: Omit<TransitionResult, 'patch' | 'afterUpdate'>,
  ): Promise<DealRecord> {
    const changed = await tx.deal.updateMany({ where: { id: deal.id, version }, data: { ...patch, version: { increment: 1 } } });
    if (changed.count !== 1) {
      const current = await tx.deal.findUnique({ where: { id: deal.id }, select: { version: true } });
      throw this.versionConflict(current?.version ?? version);
    }
    await tx.dealEvent.create({ data: {
      dealId: deal.id,
      type: event.type,
      label: event.label,
      stage: event.stage ?? deal.stage,
      subStage: event.subStage === undefined ? deal.subStage : event.subStage,
      actorId,
      metadata: event.metadata ?? {},
    } });
    await this.audit(tx, actorId, event.type, 'deal', deal.id, requestId, event.metadata ?? {});
    const updated = await tx.deal.findUnique({ where: { id: deal.id }, include: dealInclude });
    if (!updated) throw notFound('Сделка');
    return updated;
  }

  private async replaceAppointment(tx: Transaction, deal: Deal, kind: 'MEETING' | 'TEST_DRIVE' | 'HANDOVER', at: Date, vehicleId?: string) {
    await tx.appointment.updateMany({ where: { dealId: deal.id, status: 'SCHEDULED' }, data: { status: 'CANCELLED' } });
    try {
      await tx.appointment.create({ data: { dealId: deal.id, managerId: deal.managerId, vehicleId, kind, startsAt: at, endsAt: new Date(at.getTime() + HOUR) } });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const isScheduleConflict =
        (typeof error === 'object' && error !== null && 'code' in error && error.code === '23P01')
        || /23P01|appointments_(manager|vehicle)_no_overlap/.test(message);
      if (isScheduleConflict) {
        throw new AppError(409, 'APPOINTMENT_SLOT_CONFLICT', 'У менеджера или автомобиля уже есть запись на это время');
      }
      throw error;
    }
  }

  private completeActiveAppointment(tx: Transaction, dealId: string, kind?: 'MEETING' | 'TEST_DRIVE' | 'HANDOVER') {
    return tx.appointment.updateMany({ where: { dealId, status: 'SCHEDULED', ...(kind ? { kind } : {}) }, data: { status: 'COMPLETED' } });
  }

  private async nextManager(tx: Transaction): Promise<string> {
    const managers = await tx.user.findMany({
      where: { active: true, role: { code: 'manager' } },
      include: {
        managedDeals: {
          select: { id: true, closedAt: true, rating: { select: { dealScore: true, managerScore: true, processScore: true } } },
        },
      },
    });
    if (!managers.length) throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Нет доступных менеджеров');
    const allScores = managers.flatMap((m) => m.managedDeals.flatMap((d) => d.rating ? [(d.rating.dealScore + d.rating.managerScore + d.rating.processScore) / 3] : []));
    const salon = allScores.length ? allScores.reduce((sum, score) => sum + score, 0) / allScores.length : 0;
    const queue = managers.map((manager) => {
      const scores = manager.managedDeals.flatMap((deal) => deal.rating ? [(deal.rating.dealScore + deal.rating.managerScore + deal.rating.processScore) / 3] : []);
      return {
        id: manager.id,
        name: manager.fullName,
        load: manager.managedDeals.filter((deal) => !deal.closedAt).length,
        score: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : salon,
      };
    }).sort((a, b) => b.score - a.score || a.load - b.load || a.name.localeCompare(b.name));
    const freest = Math.min(...queue.map((manager) => manager.load));
    return (queue.find((manager) => manager.load <= freest + 2) ?? queue[0]!).id;
  }

  private audit(tx: Transaction, actorId: string, action: string, entityType: string, entityId: string, requestId: string, metadata: Prisma.InputJsonValue) {
    return tx.auditLog.create({ data: { actorId, action, entityType, entityId, requestId, metadata } });
  }

  private versionConflict(currentVersion: number) {
    return new AppError(412, 'VERSION_CONFLICT', 'Сделка уже изменена другим пользователем', { currentVersion });
  }
}
