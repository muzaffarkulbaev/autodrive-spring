/* Модель данных проекта.

   Ключевое отличие от v1: колонок канбана пять, а не девять.
   Оформление (финансы → договор → оплата → подготовка → выдача) свёрнуто
   в одну колонку «В процессе», внутри которой меняется только подстатус.
   Колонки «Не продано» нет — отказ сразу уходит в архив. */

/** Колонки канбана */
export const STAGES = [
  { id: 'new', name: 'Новые заявки', color: 'var(--stage-new)' },
  { id: 'meeting', name: 'Встречи', color: 'var(--stage-meeting)' },
  { id: 'td', name: 'Тест-драйв', color: 'var(--stage-td)' },
  { id: 'process', name: 'В процессе', color: 'var(--stage-fin)' },
  { id: 'sold', name: 'Продана', color: 'var(--stage-sold)' },
];

export const STAGE_IDS = STAGES.map((s) => s.id);

/** Подстатусы внутри колонки «В процессе» — идут строго по порядку */
export const SUB_STAGES = [
  { id: 'fin', name: 'Финансы', color: 'var(--stage-fin)' },
  { id: 'contract', name: 'Договор', color: 'var(--stage-contract)' },
  { id: 'pay', name: 'Оплата', color: 'var(--stage-pay)' },
  { id: 'prep', name: 'Подготовка', color: 'var(--stage-prep)' },
  { id: 'handover', name: 'Выдача', color: 'var(--stage-handover)' },
];

export const SUB_STAGE_IDS = SUB_STAGES.map((s) => s.id);

/* Сделка в архиве. В канбане такого этапа нет, но состояние нужно:
   отказ может случиться на любом шаге. */
export const LOST = { id: 'lost', name: 'Не продано', color: 'var(--stage-lost)' };

const byId = Object.fromEntries([...STAGES, ...SUB_STAGES, LOST].map((s) => [s.id, s]));

export const stageName = (id) => byId[id]?.name ?? id;
export const stageColor = (id) => byId[id]?.color ?? 'var(--text-tertiary)';

/** Полный таймлайн клиента. Тест-драйв опционален — показывается,
    только если он был, поэтому помечен отдельно. */
export const TIMELINE = [
  { id: 'new', name: 'Заявка' },
  { id: 'meeting', name: 'Встреча' },
  { id: 'td', name: 'Тест-драйв', optional: true },
  { id: 'fin', name: 'Финансы' },
  { id: 'contract', name: 'Договор' },
  { id: 'pay', name: 'Оплата' },
  { id: 'prep', name: 'Подготовка' },
  { id: 'handover', name: 'Выдача' },
  { id: 'sold', name: 'Продана' },
];

/** Приоритет — три деления, как уровень сигнала на карточке */
export const PRIORITY = [
  { level: 1, name: 'Низкий' },
  { level: 2, name: 'Средний' },
  { level: 3, name: 'Высокий' },
];

export const priorityName = (level) => PRIORITY.find((p) => p.level === level)?.name ?? '';

/** Способы оплаты. Ставка — годовые проценты для калькулятора. */
export const PAY_TYPES = [
  { id: 'cash', name: 'Наличные', rate: 0 },
  { id: 'card', name: 'Карта', rate: 0 },
  { id: 'credit', name: 'Кредит', rate: 18 },
  { id: 'installment', name: 'Рассрочка', rate: 0 },
  { id: 'leasing', name: 'Лизинг', rate: 14 },
];

export const payName = (id) => PAY_TYPES.find((p) => p.id === id)?.name ?? '';

/** Нужен ли расчёт ежемесячного платежа */
export const needsCalc = (id) => ['credit', 'installment', 'leasing'].includes(id);

/** Чек-лист предпродажной подготовки, days — срок этапа */
export const DELIVERY = [
  { id: 'inspect', name: 'Техническая проверка', days: 3 },
  { id: 'clean', name: 'Мойка и детейлинг', days: 2 },
  { id: 'accessories', name: 'Установка аксессуаров', days: 2 },
  { id: 'regdocs', name: 'Документы и регистрация', days: 1 },
  { id: 'ready', name: 'Готов к выдаче', days: 0 },
];

export const SOURCES = ['Instagram', 'Telegram', 'Сайт', 'Телефон', 'Колл-центр'];

/** Причины отказа — нужны при уходе сделки в архив */
export const LOST_REASONS = [
  'Не устроила цена',
  'Выбрал другой салон',
  'Отказ банка, задолженность не погашена',
  'Передумал покупать',
  'Отложил покупку',
  'Не выходит на связь',
];

/* Срок на погашение задолженности после отказа банка.
   Одна минута — демонстрационное значение, в реальности это дни. */
export const DEBT_DEADLINE_MS = 60_000;

/* ─────────────── Оценка клиента ───────────────

   Отзыв собирается один раз — в момент выдачи, пока клиент ещё
   в салоне и ключи уже у него на руках. Позже дозвониться и получить
   ответ почти невозможно, а оценка «по памяти через неделю» говорит
   о настроении клиента больше, чем о работе салона.

   Критериев три, и они намеренно про разное: машина могла
   понравиться, а оформление затянуться. Одна общая звезда такую
   разницу прячет, и менеджеру потом непонятно, что исправлять —
   а исправлять он может только процесс, но не цену. */
export const RATING_CRITERIA = [
  {
    id: 'deal',
    name: 'Сделка',
    question: 'Оцените сделку',
    hint: 'Цена, комплектация, условия',
  },
  {
    id: 'manager',
    name: 'Менеджер',
    question: 'Оцените работу менеджера',
    hint: 'Внимание, честность, ответы на вопросы',
  },
  {
    id: 'process',
    name: 'Процесс',
    question: 'Оцените процесс покупки',
    hint: 'Оформление, сроки, подготовка и выдача',
  },
];

export const RATING_IDS = RATING_CRITERIA.map((c) => c.id);

/** Длина шкалы. Пять звёзд — привычная мера, спорить с ней незачем */
export const STARS = 5;
