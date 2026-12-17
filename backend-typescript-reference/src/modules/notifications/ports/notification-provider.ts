import type { Prisma } from '@prisma/client';
import type { Transaction } from '../../../shared/types/prisma.js';

export interface NotificationProvider {
  enqueue(tx: Transaction, channel: string, recipient: string, template: string, payload: Prisma.InputJsonValue): Promise<unknown>;
}
