import type { Prisma } from '@prisma/client';
import type { NotificationProvider } from '../../../modules/notifications/ports/notification-provider.js';
import type { Transaction } from '../../../shared/types/prisma.js';

export class FakeNotificationProvider implements NotificationProvider {
  enqueue(tx: Transaction, channel: string, recipient: string, template: string, payload: Prisma.InputJsonValue) {
    return tx.notificationOutbox.create({ data: { channel, recipient, template, payload } });
  }
}
