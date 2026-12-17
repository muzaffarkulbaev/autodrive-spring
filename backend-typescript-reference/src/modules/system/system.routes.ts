import type { RouteDefinition } from '../../app/routes.js';
import type { SystemController } from './system.controller.js';

export const systemRoutes = (controller: SystemController): RouteDefinition[] => [
  { method: 'get', path: '/health', operationId: 'getHealth', handlers: [controller.health] },
  { method: 'get', path: '/readiness', operationId: 'getReadiness', handlers: [controller.readiness] },
];

