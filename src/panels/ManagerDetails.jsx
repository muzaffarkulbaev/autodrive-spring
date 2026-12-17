import { managerStats, funnelOf, topModelsOf } from '../features/team/teamStats.js';
import { findUser } from '../data/users.js';
import { formatPriceFull } from '../features/deals/dealView.js';

/* Карточка менеджера в правой панели.

   Таблица отвечает «сколько», панель — «где именно стоят его сделки».
   Воронка показана столбиками: провал на конкретном шаге виден сразу,
   а по одной цифре конверсии понять, где теряются клиенты, нельзя. */

export default function ManagerDetails({ id, deals }) {
  const user = findUser(id);
  if (!user) return null;

  const stats = managerStats(deals, id);
  const funnel = funnelOf(deals, id);
  const models = topModelsOf(deals, id);
  const peak = Math.max(...funnel.map((s) => s.count), 1);

  return (
    <div className="manager-details">
      <div className="details-head">
        <span className="avatar lg">{user.initials}</span>
        <div className="details-id">
          <h2 className="details-name">{user.name}</h2>
          <span className="details-stage">{user.roleLabel}</span>
        </div>
      </div>

      <div className="panel-title">Итоги</div>
      <dl className="details-list">
        {[
          ['Сделок в работе', stats.active],
          ['Продано', stats.sold],
          ['Отказов', stats.lost],
          ['Конверсия', `${stats.conversion}%`],
          ['Выручка', formatPriceFull(stats.revenue)],
          ['Средний чек', stats.average ? formatPriceFull(stats.average) : '—'],
        ].map(([label, value]) => (
          <div className="details-row" key={label}>
            <dt>{label}</dt>
            <dd className="tnum">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="panel-title">Воронка</div>
      <div className="funnel">
        {funnel.map((step) => (
          <div className="funnel-row" key={step.id}>
            <span className="funnel-name">{step.name}</span>
            <span className="funnel-bar">
              <span className="funnel-fill" style={{ width: `${(step.count / peak) * 100}%` }} />
            </span>
            <span className="funnel-count tnum">{step.count}</span>
          </div>
        ))}
      </div>

      <div className="panel-title">Требуют внимания</div>
      <dl className="details-list">
        <div className="details-row">
          <dt>Просрочено</dt>
          <dd className={`tnum${stats.overdue ? ' cell-alarm' : ''}`}>{stats.overdue}</dd>
        </div>
        <div className="details-row">
          <dt>Высокий приоритет</dt>
          <dd className="tnum">{stats.urgent}</dd>
        </div>
        <div className="details-row">
          <dt>С задолженностью</dt>
          <dd className="tnum">{stats.debt}</dd>
        </div>
      </dl>

      {models.length > 0 ? (
        <>
          <div className="panel-title">Чаще всего продаёт</div>
          <dl className="details-list">
            {models.map((m) => (
              <div className="details-row" key={m.model}>
                <dt>{m.model}</dt>
                <dd className="tnum">{m.count} шт</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
    </div>
  );
}
