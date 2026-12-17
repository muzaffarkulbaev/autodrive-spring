import type { RequestHandler } from 'express';
import type { RoleCode } from '@prisma/client';
import { AppError, accessDenied } from '../../shared/errors/app-error.js';
import type { AuthService } from './auth.service.js';

export function authenticate(authService: AuthService): RequestHandler {
  return async (req, _res, next) => {
    try {
      const header = req.header('Authorization');
      if (!header?.startsWith('Bearer ')) {
        throw new AppError(401, 'AUTHENTICATION_REQUIRED', 'Требуется авторизация');
      }
      req.auth = await authService.authenticate(header.slice(7));
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireRoles(...roles: RoleCode[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth || !roles.includes(req.auth.user.role)) return next(accessDenied());
    next();
  };
}

