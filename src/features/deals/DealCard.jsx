import PriorityBars from '../../components/PriorityBars.jsx';
import { formatDate, formatPriceShort, keyDate, dealStatus, initialsOf, carLabel } from './dealView.js';
import { dealPriority, isOverdue, priorityReason } from './priority.js';
import { DebtBadge } from './DebtTimer.jsx';

/* Карточка клиента. Раскладка повторяет UXerFlow, содержимое наше:
   аватар, имя, дата · автомобиль · приоритет, цена, статус.

   Перетаскивания нет намеренно: сделка двигается только кнопками этапа,
   иначе можно было бы утащить карточку из «Встречи» сразу в «Продана»
   в обход всего процесса. */

export default function DealCard({
  deal, active, recent, leaving, dimmed, onSelect,
}) {
  const date = keyDate(deal);
  const priority = dealPriority(deal);
  const overdue = isOverdue(deal);
  const status = dealStatus(deal);
  const price = formatPriceShort(deal.price);
  /* У завершённых сделок приоритет бессмыслен: торопиться уже некуда,
     а к концу дня карточка уйдёт в архив */
  const showPriority = deal.stage !== 'sold' && deal.stage !== 'lost';

  return (
    <button
      data-flip-id={deal.id}
      className={[
        'deal-card',
        active && 'active',
        !deal.seen && 'unseen',
        deal.debtDeadline && 'debt',
        recent && 'moved',
        leaving && 'leaving',
        dimmed && 'dimmed',
        overdue && 'overdue',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={() => !leaving && onSelect(deal.id)}
      aria-pressed={active}
      aria-hidden={leaving ? true : undefined}
    >
      <span className="deal-top">
        <span className="avatar sm">{initialsOf(deal.name)}</span>
        <span className="deal-name">{deal.name}</span>
        <span className="deal-chevron" aria-hidden="true">›</span>
        <span
          className={`deal-date${overdue ? ' overdue' : ''}`}
          title={`Срок следующего шага · ${priorityReason(deal)}`}
        >
          {formatDate(date.value, date.time)}
        </span>
      </span>

      <span className="deal-car">{carLabel(deal)}</span>

      <span className="deal-bottom">
        {showPriority ? <PriorityBars level={priority} hint={priorityReason(deal)} /> : null}
        {price ? <span className="deal-price tnum">{price}</span> : null}
        {/* Отсчёт виден прямо на доске: менеджер должен замечать
            горящий срок, не открывая карточку */}
        {deal.debtDeadline ? <DebtBadge deadline={deal.debtDeadline} /> : null}
        {/* На доске колонка уже называет этап, поэтому у новой заявки
            показываем источник — он добавляет то, чего в колонке нет */}
        <span
          key={status.text}
          className={`deal-status tone-${status.short ? 'neutral' : status.tone}`}
          style={status.color && !status.short ? { '--tag-color': status.color } : undefined}
          title={status.hint ?? undefined}
        >
          {status.short ?? status.text}
        </span>
      </span>
    </button>
  );
}
