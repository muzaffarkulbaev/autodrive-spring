import type { RequestHandler } from 'express';
import type { RouteDefinition } from '../../app/routes.js';
import type { ClientsController } from './clients.controller.js';

export const clientsRoutes = (controller: ClientsController, auth: RequestHandler): RouteDefinition[] => [
  { method: 'get', path: '/clients', operationId: 'listClients', handlers: [auth, controller.list] },
  { method: 'post', path: '/clients', operationId: 'createClient', handlers: [auth, controller.create] },
  { method: 'get', path: '/clients/:clientId', operationId: 'getClient', handlers: [auth, controller.get] },
];

