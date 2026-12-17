import { MANAGERS, OPERATORS } from '../../data/users.js';
import { TIMELINE } from '../../data/model.js';
import { currentStep } from '../deals/actions.js';
import { dealPriority, isOverdue } from '../deals/priority.js';

/* Показатели по сотрудникам.

   Считаются из тех же сделок, что видят сами менеджеры: отдельного
   учёта нет, поэтому цифра у руководителя всегда совпадает с тем, что
   у менеджера на доске. */

const isClosed = (deal) => deal.stage === 'sold' || deal.stage === 'lost';
const isActive = (deal) => !deal.archived && !isClosed(deal);

/** Показатели одного менеджера */
export function managerStats(deals, managerId) {
  const own = deals.filter((d) => d.manager === managerId);
  const active = own.filter(isActive);
  const sold = own.filter((d) => d.stage === 'sold');
  const lost = own.filter((d) => d.stage === 'lost');

  const revenue = sold.reduce((sum, d) => sum + (d.price ?? 0), 0);
  const closed = sold.length + lost.length;

  return {
    total: own.length,
    active: active.length,
    sold: sold.length,
    lost: lost.length,
    revenue,
    // Конверсия считается от закрытых, а не от всех: сделки в работе
    // ещё ничем не кончились, и записывать их в проигранные нечестно
    conversion: closed ? Math.round((sold.length / closed) * 100) : 0,
    average: sold.length ? Math.round(revenue / sold.length) : 0,
    overdue: active.filter((d) => isOverdue(d)).length,
    urgent: active.filter((d) => dealPriority(d) === 3).length,
    debt: active.filter((d) => d.debtDeadline).length,
  };
}

export const teamStats = (deals) =>
  MANAGERS.map((m) => ({ ...m, ...managerStats(deals, m.id) }));

/** Показатели оператора: сколько принял и что из этого вышло */
export function operatorStats(deals, operatorId) {
  const own = deals.filter((d) => d.createdBy === operatorId);
  const sold = own.filter((d) => d.stage === 'sold');
  const lost = own.filter((d) => d.stage === 'lost');
  const closed = sold.length + lost.length;

  return {
    total: own.length,
    active: own.filter(isActive).length,
    sold: sold.length,
    // Доля заявок оператора, дошедших до продажи, — качество звонков,
    // а не работы менеджера: плохой лид не доводится ни у кого
    quality: closed ? Math.round((sold.length / closed) * 100) : 0,
  };
}

export const operatorsStats = (deals) =>
  OPERATORS.map((o) => ({ ...o, ...operatorStats(deals, o.id) }));

/** Воронка менеджера: сколько сделок стоит на каждом шаге */
export function funnelOf(deals, managerId) {
  const own = deals.filter((d) => d.manager === managerId && isActive(d));

  return TIMELINE.filter((s) => s.id !== 'sold').map((step) => ({
    id: step.id,
    name: step.name,
    count: own.filter((d) => currentStep(d) === step.id).length,
  }));
}

/** Что менеджер продаёт чаще всего */
export function topModelsOf(deals, managerId, limit = 3) {
  const sold = deals.filter((d) => d.manager === managerId && d.stage === 'sold');
  const counts = {};
  for (const d of sold) counts[d.car] = (counts[d.car] ?? 0) + 1;

  return Object.entries(counts)
    .map(([model, count]) => ({ model, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

/** Сводка по салону — шапка раздела */
export function salonSummary(deals) {
  const sold = deals.filter((d) => d.stage === 'sold');
  const lost = deals.filter((d) => d.stage === 'lost');
  const closed = sold.length + lost.length;
  const revenue = sold.reduce((sum, d) => sum + (d.price ?? 0), 0);

  return {
    active: deals.filter(isActive).length,
    sold: sold.length,
    revenue,
    conversion: closed ? Math.round((sold.length / closed) * 100) : 0,
    overdue: deals.filter((d) => isActive(d) && isOverdue(d)).length,
  };
}

/** Столбцы таблицы менеджеров */
export const TEAM_COLUMNS = [
  { id: 'name', title: 'Менеджер', align: 'left' },
  { id: 'active', title: 'В работе' },
  { id: 'sold', title: 'Продано' },
  { id: 'conversion', title: 'Конверсия' },
  { id: 'revenue', title: 'Выручка' },
  { id: 'average', title: 'Средний чек' },
  { id: 'overdue', title: 'Просрочено' },
];
