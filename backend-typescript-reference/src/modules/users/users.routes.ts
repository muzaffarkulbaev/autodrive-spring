import type { RequestHandler } from 'express';
import type { RouteDefinition } from '../../app/routes.js';
import type { UsersController } from './users.controller.js';

export const usersRoutes = (controller: UsersController, auth: RequestHandler): RouteDefinition[] => [
  { method: 'get', path: '/users', operationId: 'listUsers', handlers: [auth, controller.list] },
];

