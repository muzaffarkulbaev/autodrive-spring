import { SUB_STAGES } from '../../data/model.js';

/* Что попадает в календарь.

   У сделки в календаре ровно одна карточка — на том времени, которое
   назначено сейчас. Назначили новое — карточка переезжает туда, а со
   старого места исчезает.

   Путь выглядит так:
     новая заявка   — в календаре нет, времени ещё не назначено
     встреча        — стоит на времени встречи
     тест-драйв     — уезжает на время тест-драйва
     оформление     — остаётся там, где стояла: финансы, договор, оплата
                      и подготовка на конкретный час не назначаются
     выдача         — переезжает на время выдачи
     завершена      — остаётся на месте до конца дня и подсвечивается
                      результатом: продана или не продано

   Хранить три отдельных события, как было раньше, неправильно: клиент,
   записанный на тест-драйв, продолжал висеть и на времени встречи,
   хотя встреча уже прошла. */

export const EVENT_KINDS = {
  meeting: { id: 'meeting', name: 'Встреча', color: 'var(--stage-meeting)' },
  td: { id: 'td', name: 'Тест-драйв', color: 'var(--stage-td)' },
  handover: { id: 'handover', name: 'Выдача', color: 'var(--stage-handover)' },
  process: { id: 'process', name: 'Оформление', color: 'var(--stage-fin)' },
  sold: { id: 'sold', name: 'Продана', color: 'var(--stage-sold)' },
  lost: { id: 'lost', name: 'Не продано', color: 'var(--stage-lost)' },
};

const at = (value) => (value ? new Date(value) : null);

/**
 * Единственное место сделки в календаре — или null, если её там нет.
 * Завершённые сделки остаются видимыми до конца текущего дня.
 */
export function activeSlot(deal, now = new Date()) {
  // Заявка без назначенного времени в расписании не существует
  if (deal.stage === 'new') return null;
  // Отказ уходит из расписания сразу, продажа досиживает день
  if (deal.archived && deal.stage !== 'sold') return null;

  if (deal.stage === 'sold' || deal.stage === 'lost') {
    const closedAt = deal.soldAt ?? deal.timeline[deal.timeline.length - 1]?.at;
    // Держим до конца дня, дальше карточка уходит вместе с рабочим днём
    if (!closedAt || !sameDay(new Date(closedAt), now)) return null;

    /* Карточка остаётся ровно там, где стояла, и только меняет вид.
       Раньше завершённая сделка вставала на время закрытия — то есть
       прыгала под линию «сейчас», хотя ничего не переназначалось. */
    const held = at(deal.handoverDate) ?? at(deal.testDrive?.at) ?? at(deal.meeting);
    if (!held) return null;

    return {
      at: held,
      kind: deal.stage,
      label: deal.stage === 'sold' ? 'Продана' : 'Не продано',
    };
  }

  if (deal.stage === 'meeting') {
    return deal.meeting ? { at: at(deal.meeting), kind: 'meeting', label: 'Встреча' } : null;
  }

  if (deal.stage === 'td') {
    return deal.testDrive?.at
      ? { at: at(deal.testDrive.at), kind: 'td', label: 'Тест-драйв' }
      : null;
  }

  if (deal.stage === 'process') {
    // Выдача назначена — карточка переезжает на её время
    if (deal.handoverDate) {
      return { at: at(deal.handoverDate), kind: 'handover', label: 'Выдача' };
    }
    // Иначе остаётся там, где была: на тест-драйве или на встрече
    const held = deal.testDrive?.at ?? deal.meeting;
    if (!held) return null;
    const sub = SUB_STAGES.find((x) => x.id === deal.subStage);
    return { at: at(held), kind: 'process', label: sub?.name ?? 'Оформление' };
  }

  return null;
}

/* Длительность приёма. Ровно столько занимает один клиент в расписании,
   и столько же занимает карточка в сетке календаря. */
export const SLOT_MS = 60 * 60 * 1000;

/**
 * Занято ли время у менеджера.
 *
 * Два клиента в одном кабинете в одно время — это не «плотный график»,
 * а ошибка: кто-то из них приедет впустую. Поэтому назначить встречу,
 * тест-драйв или выдачу на занятый час нельзя.
 *
 * Сравниваем с активными слотами: сделка занимает одно время — то,
 * которое назначено сейчас, а не всю свою историю.
 */
/* Приём нельзя назначить задним числом.

   Раньше поле принимало любую дату, включая вчерашнюю: запись просто
   не появлялась в расписании — она уже «прошла», — и менеджер видел
   пустой день, не понимая, куда делась встреча. Отдельной ошибки не
   было, потому что формально в модели ничего не нарушалось.

   Проверка устроена так же, как проверка занятого времени: поле
   краснеет, кнопка гаснет, под полем стоит объяснение. Ограничение
   касается только назначения новых приёмов — уже прошедшие встречи
   в истории сделки остаются как есть. */
export const pastSlot = (when, now = new Date()) => {
  const at = when instanceof Date ? when.getTime() : new Date(when).getTime();
  return !Number.isNaN(at) && at < now.getTime();
};

export function findConflict(deals, when, excludeDealId, now = new Date()) {
  const at = when instanceof Date ? when.getTime() : new Date(when).getTime();
  if (Number.isNaN(at)) return null;

  for (const deal of deals) {
    if (deal.id === excludeDealId) continue;
    const slot = activeSlot(deal, now);
    if (!slot) continue;

    // Пересечение приёмов длиной в час
    if (Math.abs(slot.at.getTime() - at) < SLOT_MS) {
      return { deal, at: slot.at, label: slot.label };
    }
  }

  return null;
}

/* Часы приёма — те же, что в сетке календаря */
const WORK_FROM = 8;
const WORK_TO = 19;

/**
 * Ближайшее свободное время начиная с указанного.
 *
 * Нужно, чтобы поле даты открывалось на пригодном значении. Подставлять
 * «через сутки» без оглядки на график неправильно: при плотном
 * расписании это время чаще занято, чем свободно, и менеджеру пришлось бы
 * подбирать час вручную при каждом назначении.
 */
export function nextFreeSlot(deals, from, excludeDealId, now = new Date()) {
  const slot = new Date(from);
  slot.setMinutes(slot.getMinutes() < 30 ? 30 : 60, 0, 0);

  const normalize = () => {
    if (slot.getHours() < WORK_FROM) slot.setHours(WORK_FROM, 0, 0, 0);
    if (slot.getHours() > WORK_TO) {
      slot.setDate(slot.getDate() + 1);
      slot.setHours(WORK_FROM + 1, 0, 0, 0);
    }
  };

  normalize();

  // Ограничение на случай полностью занятого графика: две недели вперёд
  for (let step = 0; step < 14 * (WORK_TO - WORK_FROM + 1); step++) {
    if (!findConflict(deals, slot, excludeDealId, now)) return new Date(slot);
    slot.setHours(slot.getHours() + 1);
    normalize();
  }

  return new Date(slot);
}

/** Карточки календаря по всем видимым сделкам */
export function dealEvents(deals, now = new Date()) {
  const events = [];

  for (const deal of deals) {
    const slot = activeSlot(deal, now);
    if (!slot) continue;
    events.push({ id: deal.id, deal, ...slot });
  }

  return events.sort((a, b) => a.at - b.at);
}

export const sameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const startOfDay = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

/** Понедельник недели, в которую попадает дата */
export const startOfWeek = (d) => {
  const x = startOfDay(d);
  // getDay(): воскресенье = 0, неделя у нас начинается с понедельника
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};

export const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

/** Шесть недель сетки месяца, начиная с понедельника */
export function monthGrid(date) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/* Раскладка пересекающихся событий по колонкам.

   Два клиента могут быть записаны на один час — если рисовать их друг
   поверх друга, второй просто исчезнет. Поэтому пересекающиеся события
   делят ширину дня между собой. */
export function layoutDay(events, slotMinutes = 60) {
  const sorted = [...events].sort((a, b) => a.at - b.at);
  const columns = [];

  for (const event of sorted) {
    const start = event.at.getTime();
    const end = start + slotMinutes * 60_000;

    // Ищем первую колонку, где нет пересечения по времени
    let placed = false;
    for (const column of columns) {
      const last = column[column.length - 1];
      if (last.at.getTime() + slotMinutes * 60_000 <= start) {
        column.push(event);
        placed = true;
        break;
      }
    }
    if (!placed) columns.push([event]);

    event.__end = end;
  }

  return sorted.map((event) => {
    const index = columns.findIndex((c) => c.includes(event));
    // Ширина считается по общему числу колонок: так события одного часа
    // получают одинаковую ширину и выстраиваются ровно
    return { event, column: index, total: Math.max(1, columns.length) };
  });
}
