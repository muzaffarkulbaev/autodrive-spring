import type { Transaction } from '../../../shared/types/prisma.js';
import { AppError, notFound } from '../../../shared/errors/app-error.js';
import type { InventoryProvider } from '../../../modules/inventory/ports/inventory-provider.js';

export class FakeInventoryProvider implements InventoryProvider {
  async reserve(tx: Transaction, vehicleId: string, dealId: string) {
    const vehicle = await tx.inventoryVehicle.findUnique({
      where: { id: vehicleId },
      include: { reservedDeal: { select: { id: true } } },
    });
    if (!vehicle) throw notFound('Автомобиль на складе');
    if (vehicle.status !== 'AVAILABLE' && vehicle.reservedDeal?.id !== dealId) {
      throw new AppError(409, 'VEHICLE_ALREADY_RESERVED', 'VIN уже зарезервирован');
    }
    await tx.deal.update({ where: { id: dealId }, data: { inventoryVehicleId: vehicleId } });
    await tx.inventoryVehicle.update({ where: { id: vehicleId }, data: { status: 'RESERVED' } });
  }

  async release(tx: Transaction, vehicleId: string, dealId: string) {
    const deal = await tx.deal.findUnique({ where: { id: dealId } });
    if (!deal || deal.inventoryVehicleId !== vehicleId) throw new AppError(409, 'CONFLICT', 'Резерв принадлежит другой сделке');
    await tx.deal.update({ where: { id: dealId }, data: { inventoryVehicleId: null } });
    await tx.inventoryVehicle.update({ where: { id: vehicleId }, data: { status: 'AVAILABLE' } });
  }
}
