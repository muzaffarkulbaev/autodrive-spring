import type { RequestHandler } from 'express';
import type { RouteDefinition } from '../../app/routes.js';
import type { NotificationsController } from './notifications.controller.js';

export const notificationsRoutes = (controller: NotificationsController, auth: RequestHandler): RouteDefinition[] => [
  { method: 'get', path: '/notifications', operationId: 'listNotifications', handlers: [auth, controller.list] },
];

