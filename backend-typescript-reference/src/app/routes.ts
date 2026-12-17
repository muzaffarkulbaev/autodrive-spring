import type { RequestHandler, Router } from 'express';

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface RouteDefinition {
  method: HttpMethod;
  path: string;
  operationId: string;
  handlers: RequestHandler[];
}

export function mountRoutes(router: Router, routes: RouteDefinition[]): void {
  for (const route of routes) {
    router[route.method](route.path, ...route.handlers);
  }
}

