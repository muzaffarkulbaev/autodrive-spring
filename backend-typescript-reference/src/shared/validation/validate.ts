import type { Request } from 'express';
import type { ZodType } from 'zod';
import { AppError } from '../errors/app-error.js';

export function parseBody<T>(schema: ZodType<T>, req: Request): T {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Запрос содержит ошибки', {
      issues: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }
  return result.data;
}

export function parseQuery<T>(schema: ZodType<T>, req: Request): T {
  const result = schema.safeParse(req.query);
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Параметры запроса содержат ошибки', {
      issues: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }
  return result.data;
}

export function parseIfMatch(req: Request): number {
  const raw = req.header('If-Match');
  const value = raw?.replace(/^W\//, '').replaceAll('"', '');
  const version = Number(value);
  if (!value || !Number.isInteger(version) || version < 1) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Требуется корректный заголовок If-Match');
  }
  return version;
}

export function requireIdempotencyKey(req: Request): string {
  const key = req.header('Idempotency-Key');
  if (!key || key.length < 8 || key.length > 100 || !/^[A-Za-z0-9._:-]+$/.test(key)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Требуется корректный Idempotency-Key');
  }
  return key;
}

