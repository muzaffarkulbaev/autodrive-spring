import type { PrismaClient } from '@prisma/client';

const money = (value: { toFixed(fractionDigits?: number): string }) => value.toFixed(0);

export class CatalogService {
  constructor(private readonly db: PrismaClient) {}

  async cars() {
    const cars = await this.db.car.findMany({
      where: { active: true },
      include: { trims: { orderBy: { price: 'asc' } }, colors: { include: { color: true } } },
      orderBy: { model: 'asc' },
    });
    return cars.map((car) => ({
      id: car.id,
      model: car.model,
      photoKey: car.photoKey,
      specs: car.specs,
      trims: car.trims.map((trim) => ({ id: trim.id, name: trim.name, price: money(trim.price), specs: trim.specs })),
      colors: car.colors.map(({ color }) => ({ id: color.id, name: color.name, hex: color.hex })),
    }));
  }

  async inventory(status?: 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'SERVICE', trimId?: string) {
    const rows = await this.db.inventoryVehicle.findMany({
      where: { ...(status ? { status } : {}), ...(trimId ? { trimId } : {}) },
      include: { reservedDeal: { select: { id: true } } },
      orderBy: { vin: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      vin: row.vin,
      trimId: row.trimId,
      colorId: row.colorId,
      status: row.status,
      reservedDealId: row.reservedDeal?.id ?? null,
    }));
  }
}

