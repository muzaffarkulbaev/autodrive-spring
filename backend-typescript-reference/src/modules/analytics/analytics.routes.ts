import type { RequestHandler } from 'express';
import type { RouteDefinition } from '../../app/routes.js';
import type { AnalyticsController } from './analytics.controller.js';

export const analyticsRoutes = (controller: AnalyticsController, auth: RequestHandler): RouteDefinition[] => [
  { method: 'get', path: '/dashboard/summary', operationId: 'getDashboardSummary', handlers: [auth, controller.dashboard] },
  { method: 'get', path: '/analytics', operationId: 'getAnalytics', handlers: [auth, controller.analytics] },
];

