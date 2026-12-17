import { hash } from 'bcryptjs';
import { PrismaClient, Prisma } from '@prisma/client';

const db = new PrismaClient();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const roles = [
  { id: id(1), code: 'operator' as const, name: 'Оператор' },
  { id: id(2), code: 'manager' as const, name: 'Менеджер' },
  { id: id(3), code: 'head' as const, name: 'Руководитель' },
  { id: id(4), code: 'admin' as const, name: 'Администратор' },
];

const users = [
  [101, 'mgr-1', 'manager', 'Азиз Рахимов', 'm.1', 'mgr2026'],
  [102, 'mgr-2', 'manager', 'Дилшод Кариев', 'm.2', 'mgr2026'],
  [103, 'mgr-3', 'manager', 'Санжар Юсупов', 'm.3', 'mgr2026'],
  [104, 'mgr-4', 'manager', 'Малика Ниязова', 'm.4', 'mgr2026'],
  [105, 'mgr-5', 'manager', 'Тимур Алиев', 'm.5', 'mgr2026'],
  [111, 'op-1', 'operator', 'Нодира Юсупова', 'op.1', 'op2026'],
  [112, 'op-2', 'operator', 'Гулнора Хакимова', 'op.2', 'op2026'],
  [113, 'op-3', 'operator', 'Бекзод Салимов', 'op.3', 'op2026'],
  [121, 'head-1', 'head', 'Рустам Абдуллаев', 'head', 'head2026'],
  [122, 'admin-1', 'admin', 'Администратор', 'admin', 'admin2026'],
] as const;

const catalog = [
  ['Chazor', [['55KM Luxe', '284043100'], ['120KM Comfort', '289310000'], ['120KM Flagship', '315200000'], ['55KM Active', '279000000']], ['White', 'Серый', 'Чёрный']],
  ['Song Plus', [['Comfort', '298000000'], ['Design', '315000000'], ['Flagship', '340000000']], ['White', 'Серый', 'Синий', 'Красный']],
  ['Song Pro', [['Comfort', '280000000'], ['Design', '298000000'], ['Flagship', '320000000']], ['White', 'Серый', 'Чёрный']],
  ['Han', [['EV Comfort', '410000000'], ['EV Premium', '445000000'], ['EV Flagship', '490000000']], ['Чёрный', 'Серый', 'Красный', 'Синий']],
  ['Tang', [['DM-i 7 мест', '560000000'], ['EV Flagship', '620000000']], ['White', 'Чёрный', 'Серый']],
  ['Seal 6', [['Dynamic', '365000000'], ['Design', '398000000'], ['AWD Performance', '440000000']], ['White', 'Серый', 'Синий', 'Чёрный']],
  ['Dolphin', [['Active', '265000000'], ['Comfort', '288000000'], ['Design', '305000000']], ['White', 'Синий', 'Серый', 'Красный']],
  ['E2', [['Comfort', '220000000'], ['Design', '242000000']], ['White', 'Серый', 'Красный']],
  ['Seagull', [['Active', '160000000'], ['Comfort', '178000000'], ['Design', '195000000']], ['White', 'Серый', 'Синий', 'Зелёный']],
  ['Yuan Plus', [['Comfort', '295000000'], ['Design', '318000000']], ['White', 'Серый', 'Зелёный', 'Чёрный']],
  ['Yuan Up', [['Comfort', '270000000'], ['Design', '290000000']], ['White', 'Серый', 'Синий', 'Зелёный']],
] as const;

const colorHex: Record<string, string> = {
  White: '#FFFFFF', 'Серый': '#777777', 'Чёрный': '#111111', 'Синий': '#2457A6',
  'Красный': '#A62C2C', 'Зелёный': '#47735B',
};

async function main() {
  for (const role of roles) {
    await db.role.upsert({ where: { code: role.code }, update: { name: role.name }, create: role });
  }
  const roleByCode = Object.fromEntries(roles.map((role) => [role.code, role.id]));
  for (const [number, _legacyId, role, fullName, login, password] of users) {
    await db.user.upsert({
      where: { login },
      update: { fullName, roleId: roleByCode[role]!, active: true },
      create: { id: id(number), login, fullName, roleId: roleByCode[role]!, passwordHash: await hash(password, 12) },
    });
  }

  const allColors = [...new Set(catalog.flatMap((entry) => entry[2]))];
  for (const [index, name] of allColors.entries()) {
    await db.color.upsert({ where: { name }, update: { hex: colorHex[name]! }, create: { id: id(300 + index), name, hex: colorHex[name]! } });
  }

  let trimNumber = 500;
  let inventoryNumber = 1000;
  for (const [carIndex, [model, trims, colors]] of catalog.entries()) {
    const carId = id(400 + carIndex);
    await db.car.upsert({ where: { model }, update: { photoKey: model, active: true }, create: { id: carId, model, photoKey: model, specs: {} } });
    for (const colorName of colors) {
      const color = await db.color.findUniqueOrThrow({ where: { name: colorName } });
      await db.carColor.upsert({ where: { carId_colorId: { carId, colorId: color.id } }, update: {}, create: { carId, colorId: color.id } });
    }
    for (const [trimName, price] of trims) {
      const trimId = id(trimNumber++);
      const trim = await db.trim.upsert({
        where: { carId_name: { carId, name: trimName } },
        update: { price: new Prisma.Decimal(price) },
        create: { id: trimId, carId, name: trimName, price: new Prisma.Decimal(price), specs: {} },
      });
      const firstColor = await db.color.findUniqueOrThrow({ where: { name: colors[0] } });
      const vin = `LC0C${String(inventoryNumber).padStart(13, '0')}`;
      await db.inventoryVehicle.upsert({
        where: { vin }, update: {},
        create: { id: id(inventoryNumber++), vin, trimId: trim.id, colorId: firstColor.id },
      });
    }
  }

  const managers = users.filter((user) => user[2] === 'manager').map((user) => id(user[0]));
  const operators = users.filter((user) => user[2] === 'operator').map((user) => id(user[0]));
  const cars = await db.car.findMany({ include: { trims: true, colors: { include: { color: true } } }, orderBy: { model: 'asc' } });
  const initialPlan = [
    ['NEW', null, 4], ['MEETING', null, 3], ['TEST_DRIVE', null, 2],
    ['PROCESS', 'FINANCE', 2], ['PROCESS', 'CONTRACT', 1], ['PROCESS', 'PAYMENT', 1],
    ['PROCESS', 'PREPARATION', 1], ['PROCESS', 'HANDOVER', 1], ['SOLD', null, 3], ['LOST', 'FINANCE', 2],
  ] as const;
  const additionalPlan = [
    ['NEW', null, 14], ['MEETING', null, 11], ['TEST_DRIVE', null, 8],
    ['PROCESS', 'FINANCE', 12], ['PROCESS', 'CONTRACT', 7], ['PROCESS', 'PAYMENT', 6],
    ['PROCESS', 'PREPARATION', 7], ['PROCESS', 'HANDOVER', 4], ['SOLD', null, 7], ['LOST', 'FINANCE', 4],
  ] as const;
  const plan = [...initialPlan, ...additionalPlan] as const;
  const names = [
    'Акмал Саидов', 'Мадина Каримова', 'Жасур Алиев', 'Нигина Юсупова',
    'Сардор Рахимов', 'Дилноза Усманова', 'Бехруз Абдуллаев', 'Шахноза Каримова',
    'Азизбек Тошматов', 'Зарина Нурматова', 'Улугбек Хамидов', 'Малика Ахмедова',
    'Темур Мирзаев', 'Севара Усманова', 'Бобур Алиев', 'Нафиса Юлдашева',
    'Камрон Холматов', 'Мохира Рахмонова', 'Шерзод Ибрагимов', 'Лола Эргашева',
  ];
  const sources = ['Instagram', 'Telegram', 'Сайт', 'Телефон', 'Колл-центр'] as const;
  let dealNumber = 2000;
  let cursor = 0;
  for (const [stage, subStage, count] of plan) {
    for (let offset = 0; offset < count; offset += 1) {
      const number = dealNumber++;
      const dealId = id(number);
      const row = cursor++;
      const existing = await db.deal.findUnique({ where: { id: dealId } });
      if (existing) continue;
      const managerId = managers[row % managers.length]!;
      const createdById = row % 3 === 0 ? operators[row % operators.length]! : managerId;
      const car = cars[row % cars.length]!;
      const trim = car.trims[0]!;
      const color = car.colors[0]!.color;
      const closed = stage === 'SOLD' || stage === 'LOST';
      const createdAt = new Date(Date.now() - (row + 2) * 86_400_000);
      const closedAt = closed ? new Date(Date.now() - offset * 86_400_000) : null;
      const client = await db.client.create({
        data: {
          id: id(3000 + row),
          fullName: `${names[row % names.length]} ${row + 1}`,
          phone: `+998 90 ${String(100 + row).padStart(3, '0')}-00-${String(row).padStart(2, '0')}`,
          normalizedPhone: `99890${String(100 + row).padStart(3, '0')}00${String(row).padStart(2, '0')}`,
          createdAt,
        },
      });
      await db.deal.create({
        data: {
          id: dealId,
          clientId: client.id,
          managerId,
          createdById,
          interestedCarId: car.id,
          trimId: ['NEW', 'MEETING', 'TEST_DRIVE'].includes(stage) ? null : trim.id,
          colorId: ['NEW', 'MEETING', 'TEST_DRIVE'].includes(stage) ? null : color.id,
          stage,
          subStage,
          source: sources[row % sources.length]!,
          price: ['NEW', 'MEETING', 'TEST_DRIVE'].includes(stage) ? null : trim.price,
          paymentType: stage === 'SOLD' ? 'cash' : null,
          deliveryStep: subStage === 'PREPARATION' ? 'clean' : subStage === 'HANDOVER' ? 'ready' : null,
          closedAt,
          soldAt: stage === 'SOLD' ? closedAt : null,
          archivedAt: closedAt,
          lostReason: stage === 'LOST' ? 'Передумал покупать' : null,
          createdAt,
          events: { create: { type: 'DEMO_SEEDED', label: 'Демо-сделка создана', stage, subStage, occurredAt: createdAt } },
        },
      });
      if (stage === 'SOLD' && offset !== 2) {
        await db.rating.create({ data: { dealId, dealScore: 4 + (offset % 2), managerScore: 5, processScore: 4, comment: 'Демо-отзыв клиента' } });
      }
      if (['MEETING', 'TEST_DRIVE'].includes(stage) || subStage === 'HANDOVER') {
        const kind = stage === 'MEETING' ? 'MEETING' : stage === 'TEST_DRIVE' ? 'TEST_DRIVE' : 'HANDOVER';
        const startsAt = new Date(Date.now() + (row + 1) * 2 * 3_600_000);
        await db.appointment.create({ data: { dealId, managerId, kind, startsAt, endsAt: new Date(startsAt.getTime() + 3_600_000) } });
      }
    }
  }

  const notificationId = id(9000);
  await db.notificationOutbox.upsert({
    where: { id: notificationId },
    update: {},
    create: { id: notificationId, channel: 'sms', recipient: '+998901000000', template: 'demo_welcome', payload: { simulated: true } },
  });
}

main()
  .then(() => process.stdout.write('AutoDrive seed completed\n'))
  .finally(async () => db.$disconnect());
