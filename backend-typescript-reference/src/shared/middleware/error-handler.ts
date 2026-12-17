import type { ErrorRequestHandler, RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { AppError } from '../errors/app-error.js';
import { logger } from '../../infrastructure/logging/logger.js';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new AppError(404, 'RESOURCE_NOT_FOUND', `Маршрут ${req.method} ${req.path} не найден`));
};

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  let appError = error instanceof AppError ? error : null;

  if (!appError && error instanceof SyntaxError && typeof error === 'object' && 'body' in error) {
    appError = new AppError(400, 'VALIDATION_ERROR', 'Тело запроса содержит некорректный JSON');
  }
  if (!appError && typeof error === 'object' && error && 'type' in error && error.type === 'entity.too.large') {
    appError = new AppError(400, 'VALIDATION_ERROR', 'Размер запроса превышает допустимый предел');
  }

  if (!appError && error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      appError = new AppError(409, 'CONFLICT', 'Уникальное значение уже используется', {
        target: error.meta?.target,
      });
    }
    if (error.code === 'P2025') appError = new AppError(404, 'RESOURCE_NOT_FOUND', 'Ресурс не найден');
  }

  if (!appError && typeof error === 'object' && error && 'code' in error && error.code === '23P01') {
    appError = new AppError(409, 'APPOINTMENT_SLOT_CONFLICT', 'Выбранное время уже занято');
  }

  if (!appError) {
    logger.error({ err: error, requestId: req.requestId }, 'Unhandled request error');
    appError = new AppError(500, 'SERVICE_UNAVAILABLE', 'Внутренняя ошибка сервера');
  }

  res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      details: appError.details,
      requestId: req.requestId,
    },
  });
};
