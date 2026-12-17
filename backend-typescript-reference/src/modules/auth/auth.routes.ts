import rateLimit from 'express-rate-limit';
import type { RouteDefinition } from '../../app/routes.js';
import type { AuthController } from './auth.controller.js';
import type { RequestHandler } from 'express';

export function authRoutes(controller: AuthController, auth: RequestHandler): RouteDefinition[] {
  const loginLimiter = rateLimit({
    windowMs: 60_000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'Слишком много попыток входа', details: {}, requestId: req.requestId },
    }),
  });

  return [
    { method: 'post', path: '/auth/login', operationId: 'login', handlers: [loginLimiter, controller.login] },
    { method: 'post', path: '/auth/logout', operationId: 'logout', handlers: [auth, controller.logout] },
    { method: 'get', path: '/auth/me', operationId: 'getCurrentUser', handlers: [auth, controller.me] },
  ];
}

