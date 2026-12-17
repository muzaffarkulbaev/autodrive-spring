import type { RequestHandler } from 'express';
import type { RouteDefinition } from '../../app/routes.js';
import type { AuditController } from './audit.controller.js';

export const auditRoutes = (controller: AuditController, auth: RequestHandler): RouteDefinition[] => [
  { method: 'get', path: '/audit', operationId: 'listAuditLog', handlers: [auth, controller.list] },
];

