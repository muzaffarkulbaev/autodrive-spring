import { Fragment, useRef, useState } from 'react';
import PriorityBars from '../../components/PriorityBars.jsx';
import DealTimeline from '../../panels/DealTimeline.jsx';
import { dealPriority, isOverdue, priorityReason } from './priority.js';
import { matchesQuery } from './dealQuery.js';
import useFlip from '../../lib/useFlip.js';
import { useStore, store } from '../../store/useStore.js';
import { DebtBadge } from './DebtTimer.jsx';
import {
  formatDate, formatPriceFull, dealStatus, initialsOf, carLabel, keyDate,
} from './dealView.js';

/* Режим списка.

   Те же сделки, что на доске, но плотнее и с сортировкой по любому
   столбцу — когда клиентов много, глазами по колонкам искать долго.

   Клик по строке раскрывает её вниз, раздвигая соседей, и показывает
   таймлайн прямо в таблице. Одновременно справа открывается панель
   с данными и действиями — как и на доске. */

const COLUMNS = [
  { id: 'name', title: 'Клиент', sortable: true },
  { id: 'phone', title: 'Телефон', sortable: true },
  { id: 'car', title: 'Автомобиль', sortable: true },
  { id: 'stage', title: 'Статус', sortable: true },
  { id: 'price', title: 'Сумма', sortable: true, align: 'right' },
  /* «Срок», а не «Дата»: в колонке стоит время следующего шага —
     когда с клиентом нужно что-то сделать, — и именно оно краснеет
     при просрочке */
  { id: 'date', title: 'Срок', sortable: true, align: 'right' },
];

export default function DealsList({ deals, selectedId, query = '', sort, onSort, onSelect }) {
  const [expandedId, setExpandedId] = useState(null);
  // Показывать ли таймлайн в раскрытой строке — общая настройка вида
  const showTimeline = useStore().ui.sections.rowTimeline;

  /* Список показывает ровно то, что передали: раздел сделок отдаёт
     активные, архив — завершённые. Решать это внутри значило бы
     запретить переиспользование. */
  const rows = deals;

  /* Строки переезжают плавно, как карточки на доске: при смене
     сортировки список перестраивается на глазах, а не подменяется
     мгновенно — иначе непонятно, что произошло. */
  const bodyRef = useRef(null);
  useFlip(bodyRef, rows.map((d) => d.id).join(','));

  /* Три состояния по кругу: по возрастанию, по убыванию, возврат к
     срочности. Третий клик обязателен — иначе, нажав однажды на столбец,
     вернуться к исходному порядку уже нельзя.

     Сортировка общая с тулбаром: выбранная здесь колонка сохранится при
     переключении на доску или календарь. */
  const toggleSort = (column) => {
    if (sort.id !== column) return onSort({ id: column, dir: 'asc' });
    if (sort.dir === 'asc') return onSort({ id: column, dir: 'desc' });
    return onSort({ id: 'urgency', dir: 'asc' });
  };

  const openRow = (deal) => {
    setExpandedId((cur) => (cur === deal.id ? null : deal.id));
    onSelect(deal.id);
  };

  /* Скрытый таймлайн не мешает раскрывать строку: панель справа всё
     равно открывается, просто в самой таблице ничего не разворачивается.
     Поэтому при выключенной настройке строка не «раскрыта». */
  const isExpanded = (deal) => showTimeline && deal.id === expandedId;

  return (
    <div className="list-wrap">
      <table className="list">
        <thead>
          <tr>
            {COLUMNS.map((col) => {
              const active = sort.id === col.id;
              return (
                <th key={col.id} className={col.align === 'right' ? 'right' : undefined}>
                  <button
                    className={`th-btn${active ? ' active' : ''}`}
                    onClick={() => toggleSort(col.id)}
                    title={`Сортировать по столбцу «${col.title}»`}
                  >
                    {col.title}
                    <span className="th-arrow" aria-hidden="true">
                      {active ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
                    </span>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody ref={bodyRef}>
          {rows.map((deal) => {
            const status = dealStatus(deal);
            const expanded = isExpanded(deal);
            const date = keyDate(deal);

            return (
              <Fragment key={deal.id}>
                <tr
                  data-flip-id={deal.id}
                  className={[
                    'list-row',
                    deal.id === selectedId && 'active',
                    expanded && 'expanded',
                    !deal.seen && 'unseen',
                    deal.debtDeadline && 'debt',
                    query && !matchesQuery(deal, query) && 'dimmed',
                  ].filter(Boolean).join(' ')}
                  onClick={() => openRow(deal)}
                >
                  <td>
                    <span className="cell-client">
                      <span className="avatar sm">{initialsOf(deal.name)}</span>
                      <span className="cell-name">{deal.name}</span>
                      {/* У завершённых сделок приоритета нет: торопиться
                          уже некуда, а метка сбивает — в архиве она
                          выглядела как незакрытая задача */}
                      {deal.stage !== 'sold' && deal.stage !== 'lost' ? (
                        <PriorityBars level={dealPriority(deal)} hint={priorityReason(deal)} />
                      ) : null}
                    </span>
                  </td>
                  <td className="muted tnum">{deal.phone}</td>
                  <td className="muted">{carLabel(deal)}</td>
                  <td>
                    <span
                      className={`deal-status tone-${status.tone}`}
                      style={status.color ? { '--tag-color': status.color } : undefined}
                      title={status.hint ?? undefined}
                    >
                      {status.text}
                    </span>
                    {deal.debtDeadline ? <DebtBadge deadline={deal.debtDeadline} /> : null}
                  </td>
                  <td className="right tnum">
                    {deal.price ? formatPriceFull(deal.price) : '—'}
                  </td>
                  <td
                    className={`right tnum${isOverdue(deal) ? ' overdue' : ''}`}
                    title={priorityReason(deal)}
                  >
                    {formatDate(date.value, date.time)}
                  </td>
                </tr>

                {expanded ? (
                  <tr className="list-detail">
                    <td colSpan={COLUMNS.length}>
                      <div className="detail-inner">
                        {/* Кнопка убирает таймлайн из таблицы совсем —
                            выбор запоминается и действует для всех строк */}
                        <button
                          className="detail-hide"
                          title="Не показывать таймлайн в списке"
                          onClick={(e) => {
                            e.stopPropagation();
                            store.toggleSection('rowTimeline');
                          }}
                          aria-label="Скрыть таймлайн"
                        >
                          ✕
                        </button>
                        <DealTimeline deal={deal} />
                      </div>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>

      {rows.length === 0 ? <p className="column-empty">Сделок нет</p> : null}
    </div>
  );
}
