import type { Transaction } from '../../../shared/types/prisma.js';

export interface InventoryProvider {
  reserve(tx: Transaction, vehicleId: string, dealId: string): Promise<void>;
  release(tx: Transaction, vehicleId: string, dealId: string): Promise<void>;
}
