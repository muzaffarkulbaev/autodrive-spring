import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from '../config/env.js';
import { prisma } from '../infrastructure/database/prisma.js';
import { logger } from '../infrastructure/logging/logger.js';
import { FakeBankingProvider } from '../infrastructure/integrations/banking/fake-banking-provider.js';
import { FakeInventoryProvider } from '../infrastructure/integrations/inventory/fake-inventory-provider.js';
import { FakePaymentProvider } from '../infrastructure/integrations/payments/fake-payment-provider.js';
import { FakeSignatureProvider } from '../infrastructure/integrations/e-signature/fake-signature-provider.js';
import { FakeNotificationProvider } from '../infrastructure/integrations/notifications/fake-notification-provider.js';
import { FakeTelephonyProvider } from '../infrastructure/integrations/telephony/fake-telephony-provider.js';
import { errorHandler, notFoundHandler } from '../shared/middleware/error-handler.js';
import { requestContext } from '../shared/middleware/request-context.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { authenticate, requireRoles } from '../modules/auth/auth.middleware.js';
import { AuthRepository } from '../modules/auth/auth.repository.js';
import { authRoutes } from '../modules/auth/auth.routes.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { UsersController } from '../modules/users/users.controller.js';
import { usersRoutes } from '../modules/users/users.routes.js';
import { UsersService } from '../modules/users/users.service.js';
import { CatalogController } from '../modules/catalog/catalog.controller.js';
import { catalogRoutes } from '../modules/catalog/catalog.routes.js';
import { CatalogService } from '../modules/catalog/catalog.service.js';
import { ClientsController } from '../modules/clients/clients.controller.js';
import { clientsRoutes } from '../modules/clients/clients.routes.js';
import { ClientsService } from '../modules/clients/clients.service.js';
import { DealsController } from '../modules/deals/deals.controller.js';
import { dealsRoutes } from '../modules/deals/deals.routes.js';
import { DealsService } from '../modules/deals/deals.service.js';
import { RatingsController } from '../modules/ratings/ratings.controller.js';
import { ratingsRoutes } from '../modules/ratings/ratings.routes.js';
import { RatingsService } from '../modules/ratings/ratings.service.js';
import { AnalyticsController } from '../modules/analytics/analytics.controller.js';
import { analyticsRoutes } from '../modules/analytics/analytics.routes.js';
import { AnalyticsService } from '../modules/analytics/analytics.service.js';
import { AuditController } from '../modules/audit/audit.controller.js';
import { auditRoutes } from '../modules/audit/audit.routes.js';
import { AuditService } from '../modules/audit/audit.service.js';
import { NotificationsController } from '../modules/notifications/notifications.controller.js';
import { notificationsRoutes } from '../modules/notifications/notifications.routes.js';
import { NotificationsService } from '../modules/notifications/notifications.service.js';
import { DevController } from '../modules/dev/dev.controller.js';
import { devRoutes } from '../modules/dev/dev.routes.js';
import { DevIntegrationService } from '../modules/dev/dev.service.js';
import { SystemController } from '../modules/system/system.controller.js';
import { systemRoutes } from '../modules/system/system.routes.js';
import { mountRoutes, type RouteDefinition } from './routes.js';

export function createApplication() {
  const authService = new AuthService(new AuthRepository(prisma));
  const authMiddleware = authenticate(authService);
  const dealsService = new DealsService(
    prisma,
    new FakeBankingProvider(),
    new FakePaymentProvider(),
    new FakeSignatureProvider(),
    new FakeInventoryProvider(),
    new FakeNotificationProvider(),
  );

  const routes: RouteDefinition[] = [
    ...systemRoutes(new SystemController(prisma)),
    ...authRoutes(new AuthController(authService), authMiddleware),
    ...usersRoutes(new UsersController(new UsersService(prisma)), authMiddleware),
    ...catalogRoutes(new CatalogController(new CatalogService(prisma)), authMiddleware),
    ...clientsRoutes(new ClientsController(new ClientsService(prisma)), authMiddleware),
    ...dealsRoutes(new DealsController(dealsService), authMiddleware),
    ...ratingsRoutes(new RatingsController(new RatingsService(prisma)), authMiddleware),
    ...analyticsRoutes(new AnalyticsController(new AnalyticsService(prisma)), authMiddleware),
    ...auditRoutes(new AuditController(new AuditService(prisma)), authMiddleware),
    ...notificationsRoutes(new NotificationsController(new NotificationsService(prisma)), authMiddleware),
    ...(env.NODE_ENV !== 'production'
      ? devRoutes(new DevController(new DevIntegrationService(prisma), dealsService, new FakeTelephonyProvider()), authMiddleware, requireRoles('operator', 'admin'))
      : []),
  ];

  const app = express();
  app.disable('x-powered-by');
  app.use(requestContext);
  if (env.NODE_ENV !== 'test') app.use(pinoHttp({ logger }));
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()), credentials: false }));
  app.use(express.json({ limit: '256kb' }));
  const router = express.Router();
  mountRoutes(router, routes);
  app.use('/api/v1', router);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, routes, services: { authService, dealsService } };
}
