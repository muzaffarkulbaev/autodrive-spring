import type { RequestHandler } from 'express';
import type { RouteDefinition } from '../../app/routes.js';
import type { DealsController } from './deals.controller.js';

export function dealsRoutes(controller: DealsController, auth: RequestHandler): RouteDefinition[] {
  const route = (method: RouteDefinition['method'], path: string, operationId: string, handler: RequestHandler): RouteDefinition => ({ method, path, operationId, handlers: [auth, handler] });
  return [
    route('get', '/deals', 'listDeals', controller.list),
    route('post', '/deals', 'createDeal', controller.create),
    route('get', '/deals/:dealId', 'getDeal', controller.get),
    route('get', '/deals/:dealId/history', 'getDealHistory', controller.history),
    route('post', '/deals/:dealId/actions/schedule-meeting', 'scheduleMeeting', controller.scheduleMeeting),
    route('post', '/deals/:dealId/actions/book-test-drive', 'bookTestDrive', controller.bookTestDrive),
    route('post', '/deals/:dealId/actions/complete-test-drive', 'completeTestDrive', controller.completeTestDrive),
    route('post', '/deals/:dealId/actions/start-processing', 'startProcessing', controller.startProcessing),
    route('post', '/deals/:dealId/actions/check-finance', 'checkFinance', controller.checkFinance),
    route('post', '/deals/:dealId/actions/retry-finance', 'retryFinance', controller.retryFinance),
    route('post', '/deals/:dealId/actions/sign-contract', 'signContract', controller.signContract),
    route('post', '/deals/:dealId/actions/confirm-payment', 'confirmPayment', controller.confirmPayment),
    route('post', '/deals/:dealId/actions/advance-delivery', 'advanceDelivery', controller.advanceDelivery),
    route('post', '/deals/:dealId/actions/schedule-handover', 'scheduleHandover', controller.scheduleHandover),
    route('post', '/deals/:dealId/actions/complete-handover', 'completeHandover', controller.completeHandover),
    route('post', '/deals/:dealId/actions/reject', 'rejectDeal', controller.reject),
  ];
}

