import { DELIVERY } from '../../data/model.js';

/* Приоритет сделки.

   Раньше он задавался вручную и застывал: клиент, отмеченный «низким»
   месяц назад, оставался низким, даже когда встреча была вчера и он
   ждёт звонка. Поэтому приоритет вычисляется из срочности — насколько
   близок или уже просрочен срок текущего шага.

   Ручной выбор остался, но в виде флага «важный клиент»: бывает VIP,
   которому нельзя дать упасть в общий поток. Флаг поднимает сделку до
   высокого приоритета и не даёт автоматике её понизить.

   Сроки по этапам — это ожидание реакции менеджера, а не жёсткий
   регламент: они лишь задают, что считать «пора заняться». */

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Сколько времени этап считается «спокойным» */
const STAGE_WINDOW = {
  new: 1 * DAY,        // связаться с новой заявкой — в течение суток
  fin: 2 * DAY,        // одобрение финансирования
  contract: 2 * DAY,   // подписание договора
  pay: 3 * DAY,        // поступление оплаты
  handover: 2 * DAY,   // назначить и провести выдачу
};

/** Момент, к которому по сделке нужно действие */
export function dueAt(deal) {
  if (deal.stage === 'sold' || deal.stage === 'lost') return null;

  // Встреча и тест-драйв привязаны к конкретной дате
  if (deal.stage === 'meeting' && deal.meeting) return new Date(deal.meeting).getTime();
  if (deal.stage === 'td' && deal.testDrive?.at) return new Date(deal.testDrive.at).getTime();
  if (deal.stage === 'new') return deal.createdAt + STAGE_WINDOW.new;

  if (deal.stage === 'process') {
    const last = deal.timeline.length ? deal.timeline[deal.timeline.length - 1].at : deal.createdAt;

    if (deal.subStage === 'handover' && deal.handoverDate) {
      return new Date(deal.handoverDate).getTime();
    }

    // У подготовки срок зависит от того, на каком шаге чек-листа стоим
    if (deal.subStage === 'prep') {
      const step = DELIVERY.find((d) => d.id === deal.delivery);
      return last + (step?.days ?? 1) * DAY;
    }

    return last + (STAGE_WINDOW[deal.subStage] ?? 2 * DAY);
  }

  return null;
}

/**
 * Приоритет 1–3.
 * Просрочено или меньше 12 часов до срока — высокий.
 * До двух суток — средний. Дальше — низкий.
 */
export function dealPriority(deal, now = Date.now()) {
  if (deal.pinned) return 3;

  const due = dueAt(deal);
  if (due === null) return 1;

  const left = due - now;
  if (left <= 12 * HOUR) return 3;
  if (left <= 2 * DAY) return 2;
  return 1;
}

/** Просрочена ли сделка — для отдельной пометки на карточке */
export const isOverdue = (deal, now = Date.now()) => {
  const due = dueAt(deal);
  return due !== null && due < now;
};

/** Почему у сделки такой приоритет — в подсказку */
export function priorityReason(deal, now = Date.now()) {
  if (deal.pinned) return 'Отмечен как важный клиент';

  const due = dueAt(deal);
  if (due === null) return 'Сделка завершена';

  const left = due - now;
  if (left < 0) {
    const days = Math.floor(-left / DAY);
    return days >= 1 ? `Просрочено на ${days} дн` : 'Срок прошёл сегодня';
  }
  if (left <= 12 * HOUR) return `Осталось ${Math.max(1, Math.round(left / HOUR))} ч`;
  return `Осталось ${Math.round(left / DAY)} дн`;
}
