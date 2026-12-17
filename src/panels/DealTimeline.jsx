import { TIMELINE, stageColor } from '../data/model.js';
import { currentStep } from '../features/deals/actions.js';
import { formatDate } from '../features/deals/dealView.js';

/* Таймлайн сделки.

   Показывает весь путь целиком, а не только пройденное: менеджер должен
   видеть, сколько шагов осталось. Тест-драйв необязателен — если его не
   было, шаг вовсе не показывается, иначе путь выглядел бы недопройденным
   у сделок, которые на самом деле идут нормально. */

const ORDER = TIMELINE.map((s) => s.id);

export default function DealTimeline({ deal }) {
  const step = currentStep(deal);
  const currentIndex = ORDER.indexOf(step);
  const lost = deal.stage === 'lost';

  const steps = TIMELINE.filter((s) => !s.optional || deal.testDrive);

  // Последнее событие каждого этапа — чтобы показать дату рядом с шагом
  const events = new Map();
  for (const entry of deal.timeline) events.set(entry.stage, entry);

  return (
    <ol className="timeline">
      {steps.map((s) => {
        const index = ORDER.indexOf(s.id);
        const done = index < currentIndex;
        const active = index === currentIndex;
        const entry = events.get(s.id);

        const state = done ? 'done' : active ? (lost ? 'lost' : 'active') : 'todo';

        return (
          <li className={`tl-step ${state}`} key={s.id}>
            <span
              className="tl-dot"
              style={{ '--dot-color': active && !lost ? stageColor(s.id) : undefined }}
            />
            <span className="tl-body">
              <span className="tl-name">{s.name}</span>
              {entry ? <span className="tl-date">{formatDate(entry.at)}</span> : null}
            </span>
          </li>
        );
      })}

      {lost ? (
        <li className="tl-step lost-end">
          <span className="tl-dot" />
          <span className="tl-body">
            <span className="tl-name">Отказ</span>
            <span className="tl-date">{deal.lostReason}</span>
          </span>
        </li>
      ) : null}
    </ol>
  );
}

/** Полная история событий — под таймлайном, в обратном порядке */
export function DealHistory({ deal }) {
  const entries = [...deal.timeline].sort((a, b) => b.at - a.at);

  return (
    <ul className="history">
      {entries.map((e, i) => (
        <li className="history-row" key={`${e.at}-${i}`}>
          <span className="history-date">{formatDate(e.at, true)}</span>
          <span className="history-event">{e.event}</span>
        </li>
      ))}
    </ul>
  );
}
