import { RATING_CRITERIA, RATING_IDS } from '../../data/model.js';
import { MANAGERS, managerLoad } from '../../data/users.js';

/* Рейтинг менеджера.

   Считается из самих сделок, как и всё остальное в проекте: отзыв
   лежит в сделке, к которой относится, отдельного хранилища оценок
   нет. Поэтому рейтинг в аналитике, отзыв в карточке клиента и
   очередь заявок у оператора никогда не разойдутся между собой.

   Оценку ставит клиент при выдаче, и относится она к трём вещам
   сразу — к сделке, к менеджеру и к процессу. Общий балл получается
   усреднением трёх, а не отдельным четвёртым вопросом: клиент,
   которого спрашивают «а теперь оцените всё вместе», отвечает
   наугад, и четвёртое число ничего не добавляет к первым трём. */

export const hasFeedback = (deal) => Boolean(deal?.rating);

/** Балл одной сделки — среднее по трём критериям */
export const dealScore = (rating) =>
  RATING_IDS.reduce((sum, id) => sum + (rating?.[id] ?? 0), 0) / RATING_IDS.length;

/** Оценённые сделки, свежие сверху */
export const feedbackOf = (deals) =>
  deals.filter(hasFeedback).sort((a, b) => (b.rating.at ?? 0) - (a.rating.at ?? 0));

/* Свод по набору сделок.

   Средние считаются по каждому критерию отдельно, а общий балл —
   среднее этих средних, а не среднее всех пятнадцати чисел подряд.
   Разницы в арифметике нет, пока у всех отзывов по три оценки, но
   так свод не сломается, если когда-нибудь появится отзыв без
   одного из критериев. */
export function ratingOf(deals) {
  const rated = deals.filter(hasFeedback);

  const by = {};
  for (const id of RATING_IDS) {
    by[id] = rated.length
      ? rated.reduce((sum, d) => sum + d.rating[id], 0) / rated.length
      : 0;
  }

  return {
    count: rated.length,
    overall: rated.length
      ? RATING_IDS.reduce((sum, id) => sum + by[id], 0) / RATING_IDS.length
      : 0,
    by,
    // Критерии с названиями — в том же порядке, что в справочнике
    rows: RATING_CRITERIA.map((c) => ({ ...c, value: by[c.id] })),
    comments: rated.filter((d) => d.rating.comment).length,
  };
}

/* ─────────────── Очередь заявок ───────────────

   Куда уходит новый клиент от оператора.

   Раньше — наименее загруженному менеджеру. Теперь первым спрашивают
   рейтинг: клиент, которого только что приняли по телефону, ещё ничей,
   и отдать его лучшему менеджеру салона — самое дешёвое, что можно
   сделать для сделки.

   Но одним рейтингом обойтись нельзя. Лучший набрал бы вдвое больше
   остальных, перестал успевать и тем же рейтингом за это заплатил,
   а половина зала осталась бы без работы. Поэтому у очереди есть
   предел отрыва: пока лучший опережает самого свободного не больше
   чем на LOAD_TOLERANCE сделок, заявки идут ему; как только
   оторвался — очередь переходит к следующему по рейтингу.

   Менеджер без единого отзыва получает средний балл салона, а не
   ноль. Иначе новичок не получил бы ни одной заявки — а без заявок
   у него никогда не появится и отзывов. */

export const LOAD_TOLERANCE = 2;

/** Менеджеры с рейтингом и загрузкой, лучшие первыми */
export function managerQueue(deals) {
  const load = managerLoad(deals);
  const salon = ratingOf(deals).overall;

  return MANAGERS.map((m) => {
    const own = ratingOf(deals.filter((d) => d.manager === m.id));
    return {
      ...m,
      ...own,
      load: load[m.id] ?? 0,
      /* Балл для очереди, а не для показа: у неоценённого он взят
         у салона, и рисовать такое число рядом с его именем было бы
         обманом — в интерфейсе у него стоит «нет оценок» */
      score: own.count ? own.overall : salon,
    };
  }).sort((a, b) => b.score - a.score || a.load - b.load || a.name.localeCompare(b.name));
}

/** Кому уйдёт следующая заявка */
export function nextManager(deals) {
  const queue = managerQueue(deals);
  const freest = Math.min(...queue.map((m) => m.load));
  return queue.find((m) => m.load <= freest + LOAD_TOLERANCE) ?? queue[0];
}

/* ─────────────── Показ ───────────────

   Балл печатается с одним знаком после запятой и запятой, а не
   точкой: разделитель в проекте везде русский. */
export const formatScore = (value) => value.toFixed(1).replace('.', ',');

export const SCORES = ['оценка', 'оценки', 'оценок'];
export const REVIEWS = ['отзыв', 'отзыва', 'отзывов'];
