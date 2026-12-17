const STAGES = {
  NEW: 'new',
  MEETING: 'meeting',
  TEST_DRIVE: 'td',
  PROCESS: 'process',
  SOLD: 'sold',
  LOST: 'lost',
};

const SUB_STAGES = {
  FINANCE: 'fin',
  CONTRACT: 'contract',
  PAYMENT: 'pay',
  PREPARATION: 'prep',
  HANDOVER: 'handover',
};

const USER_IDS = new Map([
  ['00000000-0000-4000-8000-000000000101', 'mgr-1'],
  ['00000000-0000-4000-8000-000000000102', 'mgr-2'],
  ['00000000-0000-4000-8000-000000000103', 'mgr-3'],
  ['00000000-0000-4000-8000-000000000104', 'mgr-4'],
  ['00000000-0000-4000-8000-000000000105', 'mgr-5'],
  ['00000000-0000-4000-8000-000000000111', 'op-1'],
  ['00000000-0000-4000-8000-000000000112', 'op-2'],
  ['00000000-0000-4000-8000-000000000113', 'op-3'],
  ['00000000-0000-4000-8000-000000000121', 'head-1'],
  ['00000000-0000-4000-8000-000000000122', 'admin-1'],
]);

export const toUiUserId = (apiId) => USER_IDS.get(apiId) ?? apiId;

export function catalogIndex(cars = [], inventory = []) {
  const carsById = new Map(cars.map((car) => [car.id, car]));
  const inventoryById = new Map(inventory.map((vehicle) => [vehicle.id, vehicle]));
  const trimsById = new Map();
  const colorsById = new Map();

  for (const car of cars) {
    for (const trim of car.trims) trimsById.set(trim.id, { ...trim, car });
    for (const color of car.colors) colorsById.set(color.id, color);
  }

  return { cars, inventory, carsById, inventoryById, trimsById, colorsById };
}

export function catalogSelection(index, { car, trim, color }) {
  const selectedCar = index.cars.find((item) => item.model === car) ?? index.cars[0];
  const selectedTrim = selectedCar?.trims.find((item) => item.name === trim)
    ?? selectedCar?.trims[0];
  const selectedColor = selectedCar?.colors.find((item) => item.name === color)
    ?? selectedCar?.colors[0];
  const vehicle = index.inventory.find((item) => (
    item.trimId === selectedTrim?.id
    && item.colorId === selectedColor?.id
    && item.status === 'AVAILABLE'
  ));

  return { car: selectedCar, trim: selectedTrim, color: selectedColor, vehicle };
}

function latestAppointment(deal, kind) {
  return [...(deal.appointments ?? [])]
    .reverse()
    .find((item) => item.kind === kind && item.status !== 'CANCELLED') ?? null;
}

function eventStage(event) {
  return event.stage === 'PROCESS'
    ? (SUB_STAGES[event.subStage] ?? 'process')
    : (STAGES[event.stage] ?? 'new');
}

export function toUiDeal(deal, index, previous = null) {
  const car = index.carsById.get(deal.interestedCarId);
  const trim = index.trimsById.get(deal.trimId);
  const color = index.colorsById.get(deal.colorId);
  const vehicle = index.inventoryById.get(deal.inventoryVehicleId);
  const meeting = latestAppointment(deal, 'MEETING');
  const testDrive = latestAppointment(deal, 'TEST_DRIVE');
  const handover = latestAppointment(deal, 'HANDOVER');

  return {
    id: deal.id,
    name: deal.client.fullName,
    phone: deal.client.phone,
    source: deal.source,
    createdBy: toUiUserId(deal.createdById),
    manager: toUiUserId(deal.managerId),
    stage: STAGES[deal.stage] ?? 'new',
    subStage: deal.subStage ? SUB_STAGES[deal.subStage] : null,
    pinned: deal.pinned,
    archived: Boolean(deal.archivedAt),
    seen: previous?.seen ?? true,
    createdAt: Date.parse(deal.createdAt),
    updatedAt: Date.parse(deal.updatedAt),
    soldAt: deal.soldAt ? Date.parse(deal.soldAt) : null,
    car: car?.model ?? trim?.car?.model ?? null,
    trim: trim?.name ?? null,
    color: color?.name ?? null,
    price: deal.price ? Number(deal.price) : 0,
    vin: vehicle?.vin ?? null,
    year: new Date().getFullYear(),
    meeting: meeting?.startsAt ?? null,
    testDrive: testDrive ? {
      at: testDrive.startsAt,
      car: car?.model ?? trim?.car?.model ?? null,
      trim: trim?.name ?? null,
      done: testDrive.status === 'COMPLETED',
    } : null,
    paymentType: deal.paymentType,
    creditChecked: deal.subStage !== 'FINANCE' && deal.stage === 'PROCESS',
    delivery: deal.deliveryStep,
    handoverDate: handover?.startsAt ?? null,
    debtDeadline: deal.debtDeadline ? Date.parse(deal.debtDeadline) : null,
    lostReason: deal.lostReason,
    lostComment: deal.lostComment,
    agreementNo: deal.contract?.number ?? null,
    signMethod: deal.contract?.method === 'fake_e_signature' ? 'Электронная подпись' : (deal.contract ? 'В салоне' : null),
    paymentStatus: ['PREPARATION', 'HANDOVER'].includes(deal.subStage) || deal.stage === 'SOLD' ? 'paid' : null,
    rating: deal.rating ? {
      deal: deal.rating.deal,
      manager: deal.rating.manager,
      process: deal.rating.process,
      comment: deal.rating.comment,
      at: Date.parse(deal.rating.createdAt),
    } : null,
    timeline: (deal.history ?? []).map((event) => ({
      at: Date.parse(event.occurredAt),
      event: event.label,
      stage: eventStage(event),
    })),
    version: deal.version,
  };
}
