import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/shared/errors/app-error.js';
import { assertActive, assertStartProcessing, assertState } from '../../src/modules/deals/state-machine.js';

describe('deal state machine', () => {
  it('allows the required current state', () => {
    expect(() => assertState({ stage: 'PROCESS', subStage: 'FINANCE', closedAt: null }, 'PROCESS', 'FINANCE')).not.toThrow();
  });

  it('rejects skipped stages', () => {
    expect(() => assertState({ stage: 'NEW', subStage: null, closedAt: null }, 'PROCESS', 'PAYMENT'))
      .toThrowError(AppError);
  });

  it('allows processing after meeting or test drive only', () => {
    expect(() => assertStartProcessing({ stage: 'MEETING', subStage: null, closedAt: null })).not.toThrow();
    expect(() => assertStartProcessing({ stage: 'TEST_DRIVE', subStage: null, closedAt: null })).not.toThrow();
    expect(() => assertStartProcessing({ stage: 'NEW', subStage: null, closedAt: null })).toThrow();
  });

  it('makes closed deals immutable', () => {
    expect(() => assertActive({ stage: 'SOLD', subStage: null, closedAt: new Date() })).toThrow();
  });
});

