import type { RequestHandler } from 'express';
import type { RouteDefinition } from '../../app/routes.js';
import type { RatingsController } from './ratings.controller.js';

export const ratingsRoutes = (controller: RatingsController, auth: RequestHandler): RouteDefinition[] => [
  { method: 'get', path: '/ratings/managers', operationId: 'listManagerRatings', handlers: [auth, controller.managers] },
];

