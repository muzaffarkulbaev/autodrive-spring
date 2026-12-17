import { useMemo, useState } from 'react';
import {
  teamStats, operatorsStats, salonSummary, TEAM_COLUMNS,
} from './teamStats.js';
import { formatPriceFull, formatPriceShort } from '../deals/dealView.js';

/* Раздел руководителя: кто как работает.

   Таблица, а не карточки: сравнивать людей удобнее по строкам с
   одинаковыми столбцами, а карточки заставляют бегать глазами.

   Админ дополнительно видит операторов — у них другая работа и другие
   показатели, поэтому это отдельная таблица, а не общий список. */

const formatCell = (row, column) => {
  switch (column) {
    case 'name': return row.name;
    case 'conversion': return `${row.conversion}%`;
    case 'revenue': return formatPriceShort(row.revenue) ?? '—';
    case 'average': return row.average ? formatPriceShort(row.average) : '—';
    default: return row[column];
  }
};

export default function TeamPage({ user, deals, selection, onSelect }) {
  const [sort, setSort] = useState({ id: 'sold', dir: 'desc' });

  const rows = useMemo(() => {
    const stats = teamStats(deals);
    const factor = sort.dir === 'desc' ? -1 : 1;

    return [...stats].sort((a, b) => {
      const va = sort.id === 'name' ? a.name.toLowerCase() : a[sort.id];
      const vb = sort.id === 'name' ? b.name.toLowerCase() : b[sort.id];
      if (va === vb) return 0;
      return (va > vb ? 1 : -1) * factor;
    });
  }, [deals, sort]);

  const operators = useMemo(() => operatorsStats(deals), [deals]);
  const summary = useMemo(() => salonSummary(deals), [deals]);

  const best = useMemo(
    () => [...rows].sort((a, b) => b.sold - a.sold)[0] ?? null,
    [rows]
  );

  const toggleSort = (id) =>
    setSort((cur) => ({ id, dir: cur.id === id && cur.dir === 'desc' ? 'asc' : 'desc' }));

  const selectedId = selection?.type === 'manager' ? selection.id : null;

  return (
    <div className="page page-full team">
      <div className="team-summary">
        {[
          { label: 'Сделок в работе', value: summary.active },
          { label: 'Продано', value: summary.sold },
          { label: 'Выручка', value: `${formatPriceShort(summary.revenue) ?? '0'}` },
          { label: 'Конверсия', value: `${summary.conversion}%` },
          { label: 'Просрочено', value: summary.overdue, alarm: summary.overdue > 0 },
        ].map((item) => (
          <div className={`team-metric${item.alarm ? ' alarm' : ''}`} key={item.label}>
            <span className="team-metric-value tnum">{item.value}</span>
            <span className="team-metric-label">{item.label}</span>
          </div>
        ))}
      </div>

      <div className="team-table-wrap">
        <table className="list team-table">
          <thead>
            <tr>
              {TEAM_COLUMNS.map((col) => (
                <th key={col.id} className={col.align === 'left' ? undefined : 'right'}>
                  <button
                    className={`th-btn${sort.id === col.id ? ' active' : ''}`}
                    onClick={() => toggleSort(col.id)}
                  >
                    {col.title}
                    <span className="th-arrow" aria-hidden="true">
                      {sort.id === col.id ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                className={`list-row${row.id === selectedId ? ' active' : ''}`}
                onClick={() => onSelect({ type: 'manager', id: row.id })}
              >
                {TEAM_COLUMNS.map((col) => (
                  <td key={col.id} className={col.align === 'left' ? undefined : 'right tnum'}>
                    {col.id === 'name' ? (
                      <span className="cell-client">
                        <span className="avatar sm">{row.initials}</span>
                        <span className="cell-name">{row.name}</span>
                        {/* Лучший по продажам помечен: в таблице из пяти
                            строк это считывается быстрее, чем сравнение
                            чисел глазами */}
                        {best && row.id === best.id && row.sold > 0 ? (
                          <span className="team-best">лидер</span>
                        ) : null}
                      </span>
                    ) : (
                      <span className={col.id === 'overdue' && row.overdue > 0 ? 'cell-alarm' : undefined}>
                        {formatCell(row, col.id)}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        {/* Операторы — работа другого рода, поэтому отдельная таблица.
            Видна только администратору. */}
        {user.role === 'admin' ? (
          <>
            <div className="panel-title team-subtitle">Колл-центр</div>
            <table className="list team-table">
              <thead>
                <tr>
                  <th>Оператор</th>
                  <th className="right">Принято заявок</th>
                  <th className="right">В работе</th>
                  <th className="right">Дошло до продажи</th>
                  <th className="right">Качество</th>
                </tr>
              </thead>
              <tbody>
                {operators.map((op) => (
                  <tr className="list-row" key={op.id}>
                    <td>
                      <span className="cell-client">
                        <span className="avatar sm">{op.initials}</span>
                        <span className="cell-name">{op.name}</span>
                      </span>
                    </td>
                    <td className="right tnum">{op.total}</td>
                    <td className="right tnum">{op.active}</td>
                    <td className="right tnum">{op.sold}</td>
                    <td className="right tnum">{op.quality}%</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <p className="team-note">
              Качество — доля закрытых заявок оператора, дошедших до продажи. Слабый лид не
              доводится ни одним менеджером, поэтому показатель говорит о звонках, а не о зале.
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}
