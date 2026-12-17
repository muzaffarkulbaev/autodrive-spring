import { CATALOG } from './catalog.js';
import { MANAGERS, OPERATORS } from './users.js';
import { SUB_STAGE_IDS, LOST_REASONS, DELIVERY, PAY_TYPES } from './model.js';

/* Генератор демо-данных.

   Детерминированный: один и тот же сид даёт одинаковый набор сделок.
   Это важно — после сброса данных демо должно выглядеть так же, иначе
   невозможно ни показать одно и то же дважды, ни отладить баг. */

function rng(seed = 20260819) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

/* Имена собираются из двух списков: сделок теперь под две сотни,
   и готового перечня на каждую не напасёшься. */
const FIRST_M = [
  'Азиз', 'Дилшод', 'Санжар', 'Тимур', 'Бекзод', 'Отабек', 'Улугбек', 'Фаррух',
  'Шохрух', 'Жасур', 'Азамат', 'Илья', 'Михаил', 'Артём', 'Пётр', 'Максим',
  'Николай', 'Сергей', 'Денис', 'Владимир', 'Родион', 'Григорий', 'Александр',
  'Иннокентий', 'Музаффар', 'Рустам', 'Камрон', 'Элёр', 'Достон', 'Хуршид',
];

const FIRST_F = [
  'Нодира', 'Гулнора', 'Малика', 'Шахло', 'Севара', 'Динара', 'Зухра', 'Лола',
  'Камила', 'Ясмина', 'София', 'Мария', 'Анна', 'Олеся', 'Варвара', 'Елена',
  'Ирина', 'Дарья', 'Наргиза', 'Феруза', 'Мадина', 'Сабина', 'Гулбахор',
];

const LAST_M = [
  'Каримов', 'Рахимов', 'Юсупов', 'Алиев', 'Салимов', 'Турсунов', 'Назаров',
  'Нурматов', 'Эргашев', 'Ибрагимов', 'Абдуллаев', 'Хакимов', 'Мирзаев',
  'Тошев', 'Ахмедов', 'Саидов', 'Юнусов', 'Громов', 'Кузнецов', 'Носов',
  'Ковалёв', 'Петров', 'Титов', 'Морозов', 'Лебедев', 'Зайцев', 'Зотов',
  'Крылов', 'Клюев', 'Уваров', 'Тимофеев', 'Кузьмин', 'Зуев', 'Панов',
  'Фёдоров', 'Соколов', 'Волков', 'Белов', 'Ким',
];

const femaleForm = (last) => {
  if (last.endsWith('ий') || last.endsWith('ый')) return `${last.slice(0, -2)}ая`;
  if (last.endsWith('ов') || last.endsWith('ев') || last.endsWith('ин')) return `${last}а`;
  return last;
};

/* Сколько сделок в каком состоянии. Числа подобраны так, чтобы канбан
   выглядел живым: заявок и оформления заметно больше, чем тест-драйвов.

   Множитель нужен из-за того, что менеджер видит только своих клиентов:
   общий объём делится примерно на пятерых, и без него у каждого
   оставалась бы горстка карточек на всю доску. */
const PLAN = [
  { stage: 'new', count: 16 },
  { stage: 'meeting', count: 14 },
  { stage: 'td', count: 9 },
  { stage: 'process', sub: 'fin', count: 9 },
  { stage: 'process', sub: 'contract', count: 7 },
  { stage: 'process', sub: 'pay', count: 7 },
  { stage: 'process', sub: 'prep', count: 5 },
  { stage: 'process', sub: 'handover', count: 3 },
  { stage: 'sold', count: 7 },
  { stage: 'sold', count: 14, archived: true },
  { stage: 'lost', count: 9, archived: true },
];

/* Источники неравномерны: колл-центр — основной канал, и это важно
   не для реализма, а потому что заявка из колл-центра закрепляется за
   оператором. При равномерном раскладе на каждого из трёх операторов
   приходилась бы горстка обращений, и их раздел выглядел бы пустым. */
const SOURCE_WEIGHTS = [
  { source: 'Колл-центр', weight: 35 },
  { source: 'Instagram', weight: 20 },
  { source: 'Телефон', weight: 15 },
  { source: 'Telegram', weight: 15 },
  { source: 'Сайт', weight: 15 },
];

const TOTAL_WEIGHT = SOURCE_WEIGHTS.reduce((a, s) => a + s.weight, 0);

/* ─────────────── Отзывы клиентов ───────────────

   Оценки раздаются только выданным машинам: отзыв собирается в момент
   выдачи, и у сделки, которая до неё не дошла, взяться ему неоткуда.

   Часть выдач остаётся без отзыва намеренно — клиент спешил, отказался,
   забирал машину в конце дня. Без этого интерфейс никогда не показал бы
   состояние «оценки нет», а оно рабочее и должно выглядеть осмысленно.

   Менеджеры работают по-разному, и это задано числом, а не случайностью.
   При равном уровне все пятеро получали бы примерно один средний балл,
   очередь заявок у оператора выстраивалась бы по третьему знаку после
   запятой и прыгала бы от каждой новой оценки — раздел выглядел бы
   сломанным, хотя считал бы верно. */
const QUALITY = {
  'mgr-1': 0.9,   // Азиз — лучший в зале
  'mgr-2': 0.45,
  'mgr-3': 0.7,
  'mgr-4': 0.8,
  'mgr-5': 0.25,  // Тимур — новичок, клиенты жалуются на сроки
};

/* Комментарии разложены по тому, что клиент поставил. Общий набор на
   все случаи давал «Всё отлично!» под тремя звёздами — а именно
   расхождение балла с текстом первым делом и замечают. */
const COMMENTS = {
  good: [
    'Всё понравилось. Менеджер подобрал комплектацию под бюджет и ничего не навязывал.',
    'Отвечали на звонки даже в выходной. Машину отдали на день раньше срока.',
    'Второй автомобиль беру в этом салоне, и снова без единого нарекания.',
    'Спокойно объяснили разницу между комплектациями, дали время подумать.',
    'Оформление заняло меньше, чем обещали. Приятно удивлён.',
  ],
  fair: [
    'В целом нормально, но выдачу перенесли на два дня без объяснений.',
    'Машина хорошая, а документы готовили долго — пришлось приезжать дважды.',
    'Менеджер помог, но до него было не дозвониться в середине дня.',
    'Ожидал, что аксессуары поставят сразу, в итоге записали на другой день.',
  ],
  poor: [
    'Статус сделки приходилось узнавать самому — никто не перезванивал.',
    'Обещали одну комплектацию, а привезли другую. Разбирались неделю.',
    'Сроки сдвигали трижды. Машина устраивает, отношение — нет.',
    'На вопросы по кредиту внятно не ответили, считал всё сам.',
  ],
};

/* Реплики клиентов при отказе. Привязаны к причине: общий набор давал
   «дорого» под отказом «не выходит на связь», а расхождение текста
   с причиной первым делом и замечают.

   Комментарий есть не у всех: менеджер записывает его, когда клиент
   объяснился, а половина уходит молча. */
const LOST_NOTES = {
  'Не устроила цена': [
    'Нашёл ту же комплектацию на семь миллионов дешевле, готов вернуться при скидке.',
    'Устроило всё, кроме цены на страховку — считает, что навязали.',
  ],
  'Выбрал другой салон': [
    'У конкурента машина была в наличии, ждать два месяца не захотел.',
    'Ушёл туда, где дали больше за trade-in.',
  ],
  'Передумал покупать': [
    'Отложил до весны: ждёт решения по ипотеке.',
    'Жена настояла на другом кузове, будут выбирать заново.',
  ],
  'Отложил покупку': [
    'Вернётся после Нового года, просил не терять контакт.',
    'Ждёт продажи своей машины, ориентировочно месяц.',
  ],
  'Не выходит на связь': [
    'Не берёт трубку восьмой день, сообщения не читает.',
  ],
};

const DAY = 86_400_000;

/* Встречи, тест-драйвы и выдачи ставим в рабочие часы салона.

   Иначе время наследовалось от момента создания заявки и попадало куда
   угодно — в календаре появлялись встречи в три часа ночи, вне сетки
   рабочего дня. */
function workTime(ms, int) {
  const d = new Date(ms);
  d.setHours(int(9, 18), int(0, 1) === 0 ? 0 : 30, 0, 0);
  return d.getTime();
}

/* Отзыв одной сделки.

   Балл считается от уровня менеджера с разбросом: у хорошего попадаются
   четвёрки, у слабого — пятёрки, иначе оценки выглядят проставленными
   по шаблону, а не людьми. Критерии расходятся между собой по той же
   причине и потому, что так оно и бывает: машина понравилась, а сроки
   сорвали — это две разные оценки в одном отзыве. */
function makeRating(deal, at, { int, pick, rand }) {
  const quality = QUALITY[deal.manager] ?? 0.5;

  const star = () => {
    const base = 2.9 + quality * 2.0 + (rand() - 0.5) * 1.3;
    return Math.max(1, Math.min(5, Math.round(base)));
  };

  const rating = { deal: star(), manager: star(), process: star(), comment: null, at };
  const mean = (rating.deal + rating.manager + rating.process) / 3;

  /* Комментарий оставляет меньшая часть клиентов, и недовольные —
     заметно чаще: молча уходят те, у кого всё прошло гладко. */
  const talks = mean < 3.5 ? 0.7 : mean < 4.5 ? 0.45 : 0.3;
  if (rand() < talks) {
    rating.comment = pick(mean >= 4.5 ? COMMENTS.good : mean >= 3.3 ? COMMENTS.fair : COMMENTS.poor);
  }

  // Отзыв ставится в тот же день, что и выдача, но не в ту же секунду
  rating.at = at + int(5, 90) * 60_000;
  return rating;
}

export function generateDeals(seed) {
  const rand = rng(seed);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const int = (min, max) => min + Math.floor(rand() * (max - min + 1));

  const now = Date.now();
  const used = new Set();
  const deals = [];
  let n = 0;
  let managerTurn = 0;
  let operatorTurn = 0;

  const pickSource = (r) => {
    let acc = r * TOTAL_WEIGHT;
    for (const s of SOURCE_WEIGHTS) {
      acc -= s.weight;
      if (acc <= 0) return s.source;
    }
    return SOURCE_WEIGHTS[0].source;
  };

  const makeName = () => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const female = rand() > 0.55;
      const last = pick(LAST_M);
      const name = female
        ? `${pick(FIRST_F)} ${femaleForm(last)}`
        : `${pick(FIRST_M)} ${last}`;
      if (!used.has(name)) {
        used.add(name);
        return name;
      }
    }
    return `Клиент ${used.size + 1}`;
  };

  for (const row of PLAN) {
    for (let i = 0; i < row.count; i++) {
      const name = makeName();
      const car = pick(CATALOG);
      const position = pick(car.positions);
      /* Ответственных раздаём по кругу, а не случайно: при случайном
         выборе кому-то доставалось вдвое больше остальных, и у части
         сотрудников доска выглядела пустой. В жизни заявки тоже
         распределяются автоназначением по загрузке. */
      const manager = MANAGERS[managerTurn++ % MANAGERS.length];
      const source = pickSource(rand());
      // Заявка из колл-центра всегда заведена оператором, остальные — менеджером
      const createdBy =
        source === 'Колл-центр' ? OPERATORS[operatorTurn++ % OPERATORS.length].id : manager.id;

      // Чем дальше сделка по воронке, тем раньше она была заведена
      const age = row.archived ? int(14, 90) : int(0, 30);
      const createdAt = now - age * DAY - int(0, 20) * 3_600_000;

      const deal = {
        id: `d-${String(++n).padStart(3, '0')}`,
        name,
        phone: `+998 ${pick(['90', '91', '93', '94', '97', '98', '99'])} ${int(100, 999)}-${String(int(0, 99)).padStart(2, '0')}-${String(int(0, 99)).padStart(2, '0')}`,
        source,
        createdBy,
        manager: manager.id,

        stage: row.stage === 'lost' ? 'lost' : row.stage,
        subStage: row.sub ?? null,
        // Приоритет теперь вычисляется из срочности, вручную задаётся
        // только исключение — важный клиент
        pinned: rand() > 0.9,
        archived: Boolean(row.archived),
        seen: rand() > 0.25,
        createdAt,

        // Автомобиль появляется с этапа оформления, до него клиент только «интересуется»
        car: car.model,
        trim: position.name,
        color: pick(car.colors),
        price: position.price,
        vin: null,
        year: 2026,

        meeting: null,
        testDrive: null,

        paymentType: null,
        delivery: null,
        debtDeadline: null,
        lostReason: null,
        lostComment: null,
        rating: null,
        timeline: [],
      };

      applyStage(deal, row, { now, int, pick, rand, n });
      deals.push(deal);
    }
  }

  return deals.sort((a, b) => b.createdAt - a.createdAt);
}

/** Достраивает поля, которые появляются только на определённых этапах */
function applyStage(deal, row, { now, int, pick, rand, n }) {
  const stage = row.stage;

  /* Отказ мог случиться на любом шаге, поэтому для архивной сделки
     сначала выбираем, докуда она успела дойти, и только потом строим
     историю до этой точки. Без этого у отказных не было бы таймлайна. */
  const lostAt = stage === 'lost' ? pick(['meeting', ...SUB_STAGE_IDS]) : null;
  const current = stage === 'process' ? row.sub : (lostAt ?? stage);

  const order = ['new', 'meeting', 'td', 'fin', 'contract', 'pay', 'prep', 'handover', 'sold'];
  const reached = (id) => order.indexOf(id) <= order.indexOf(current);

  deal.timeline.push({ at: deal.createdAt, event: 'Заявка создана', stage: 'new' });

  const bare = () => {
    // До оформления автомобиль ещё не выбран — есть только интерес к модели
    deal.trim = null;
    deal.color = null;
    deal.price = 0;
  };

  if (current === 'new') {
    bare();
    if (stage === 'lost') markLost(deal, { pick, rand, at: deal.createdAt });
    return;
  }

  // Встреча: у активных — в ближайшие дни, у прошедших этапов — в прошлом
  const meetingAt = workTime(
    current === 'meeting' && !lostAt ? now + int(0, 6) * DAY : deal.createdAt + int(1, 4) * DAY,
    int
  );
  deal.meeting = new Date(meetingAt).toISOString();
  deal.timeline.push({ at: meetingAt, event: 'Назначена встреча', stage: 'meeting' });

  if (current === 'meeting') {
    bare();
    if (stage === 'lost') markLost(deal, { pick, rand, at: meetingAt });
    return;
  }

  // Тест-драйв — необязательное ответвление. У части сделок его просто нет.
  const hadTestDrive = current === 'td' || rand() > 0.6;
  if (hadTestDrive) {
    const tdAt = workTime(current === 'td' ? now + int(0, 4) * DAY : meetingAt + DAY, int);
    deal.testDrive = {
      at: new Date(tdAt).toISOString(),
      car: deal.car,
      done: current !== 'td' || rand() > 0.5,
    };
    deal.timeline.push({ at: tdAt, event: 'Тест-драйв', stage: 'td' });
  }

  if (current === 'td') return;

  // Оформление: способ оплаты выбран, дальше идут этапы
  deal.paymentType = pick(PAY_TYPES).id;
  deal.vin = `LC0C${int(10000, 99999)}${int(100000, 999999)}`;

  const marks = [
    ['fin', 'Финансирование одобрено'],
    ['contract', 'Договор подписан'],
    ['pay', 'Оплата подтверждена'],
    ['prep', 'Начата предпродажная подготовка'],
    ['handover', 'Назначена выдача'],
    ['sold', 'Автомобиль выдан'],
  ];

  /* Пройденные этапы не должны уезжать в будущее.

     Каждый шаг прибавлял к дате от одного до трёх дней, и у сделки,
     заведённой неделю назад и дошедшей до выдачи, шесть таких шагов
     складывались в две-три недели — «продана» оказывалась помечена
     завтрашним числом. На графике выручки такие продажи вставали
     правее сегодня, а в разрезах «за месяц» пропадали вовсе.

     Поэтому естественные сроки сжимаются, если не помещаются между
     встречей и сегодняшним днём: порядок и пропорции этапов
     сохраняются, а вся цепочка укладывается в прошлое. */
  const chain = [];
  for (const [id, event] of marks) {
    if (!reached(id)) break;
    chain.push({ id, event, step: int(1, 3) * DAY });
  }

  const natural = chain.reduce((sum, m) => sum + m.step, 0);
  const room = now - meetingAt;
  const squeeze = natural > 0 && room > 0 && natural > room ? room / natural : 1;

  let at = meetingAt;
  for (const m of chain) {
    at += m.step * squeeze;
    deal.timeline.push({ at: Math.round(at), event: m.event, stage: m.id });
  }

  /* Документы и оплата проставляются тем, кто до них дошёл: без этого
     разрезы архива «Договоры» и «Оплаченные» оставались пустыми */
  if (reached('contract')) {
    deal.agreementNo = `AD-${new Date(deal.createdAt).getFullYear()}-${String(1000 + n).slice(-4)}`;
    deal.signMethod = pick(['В салоне', 'Электронная подпись']);
  }
  if (reached('pay')) deal.paymentStatus = 'paid';
  if (reached('prep')) deal.delivery = pick(DELIVERY).id;
  if (current === 'sold') {
    deal.soldAt = Math.round(at);
    // Каждая пятая выдача проходит без отзыва — клиент не стал оценивать
    if (rand() > 0.2) deal.rating = makeRating(deal, deal.soldAt, { int, pick, rand });
  }
  if (stage === 'lost') {
    deal.subStage = lostAt;
    markLost(deal, { pick, rand, at });
  }

  deal.timeline.sort((a, b) => a.at - b.at);
}

/** Общая концовка для отказных сделок */
function markLost(deal, { pick, rand, at }) {
  deal.lostReason = pick(LOST_REASONS);

  // Примерно каждый второй отказ объяснён словами, остальные — молча
  const notes = LOST_NOTES[deal.lostReason];
  deal.lostComment = notes && rand() > 0.45 ? pick(notes) : null;

  deal.timeline.push({ at: at + DAY, event: `Отказ: ${deal.lostReason}`, stage: 'lost' });
  deal.timeline.sort((a, b) => a.at - b.at);
}
