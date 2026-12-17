import type { RequestHandler } from 'express';
import type { RouteDefinition } from '../../app/routes.js';
import type { CatalogController } from './catalog.controller.js';

export const catalogRoutes = (controller: CatalogController, auth: RequestHandler): RouteDefinition[] => [
  { method: 'get', path: '/catalog/cars', operationId: 'listCars', handlers: [auth, controller.cars] },
  { method: 'get', path: '/catalog/inventory', operationId: 'listInventory', handlers: [auth, controller.inventory] },
];

