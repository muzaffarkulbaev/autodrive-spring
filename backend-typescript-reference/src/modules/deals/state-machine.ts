import type { DealStage, DealSubStage } from '@prisma/client';
import { AppError } from '../../shared/errors/app-error.js';

export interface DealState {
  stage: DealStage;
  subStage: DealSubStage | null;
  closedAt: Date | null;
}

export function assertActive(deal: DealState): void {
  if (deal.closedAt || deal.stage === 'SOLD' || deal.stage === 'LOST') {
    throw new AppError(409, 'DEAL_TRANSITION_NOT_ALLOWED', 'Завершённую сделку нельзя изменить');
  }
}

export function assertState(deal: DealState, stage: DealStage, subStage?: DealSubStage): void {
  assertActive(deal);
  if (deal.stage !== stage || (subStage !== undefined && deal.subStage !== subStage)) {
    throw new AppError(409, 'DEAL_TRANSITION_NOT_ALLOWED', 'Переход сделки недоступен', {
      currentStage: deal.stage,
      currentSubStage: deal.subStage,
      requiredStage: stage,
      requiredSubStage: subStage ?? null,
    });
  }
}

export function assertStartProcessing(deal: DealState): void {
  assertActive(deal);
  if (!['MEETING', 'TEST_DRIVE'].includes(deal.stage)) {
    throw new AppError(409, 'DEAL_TRANSITION_NOT_ALLOWED', 'Оформление доступно после встречи или тест-драйва');
  }
}

