import type { RequestHandler } from 'express';
import type { RouteDefinition } from '../../app/routes.js';
import type { DevController } from './dev.controller.js';

export const devRoutes = (
  controller: DevController,
  auth: RequestHandler,
  operatorOrAdmin: RequestHandler,
): RouteDefinition[] => [
  { method: 'post', path: '/dev/integrations/banking/webhooks', operationId: 'receiveFakeBankWebhook', handlers: [controller.bankWebhook] },
  { method: 'post', path: '/dev/integrations/payments/webhooks', operationId: 'receiveFakePaymentWebhook', handlers: [controller.paymentWebhook] },
  { method: 'post', path: '/dev/integrations/telephony/calls', operationId: 'createFakeIncomingCall', handlers: [auth, operatorOrAdmin, controller.incomingCall] },
];

