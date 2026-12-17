import { useMemo, useRef, useState } from 'react';
import useFlip from '../../lib/useFlip.js';
import PriorityBars from '../../components/PriorityBars.jsx';
import { dealPriority } from './priority.js';
import { carLabel } from './dealView.js';
import { matchesQuery } from './dealQuery.js';
import {
  EVENT_KINDS, dealEvents, sameDay, startOfDay, startOfWeek, addDays, monthGrid, layoutDay,
} from './calendarData.js';

/* Календарь сделок.

   Три режима. Месяц даёт обзор загрузки, неделя и день — расписание по
   часам. Текущий день заливается, текущее время отмечается линией: без
   неё в сетке часов невозможно понять, что уже прошло, а что впереди.

   Карточки здесь намеренно мельче, чем на доске: в ячейку дня их
   помещается несколько, и подробности вытеснили бы само расписание. */

const HOURS = { from: 8, to: 20 };
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTHS = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];
const MODES = [
  { id: 'month', name: 'Месяц' },
  { id: 'week', name: 'Неделя' },
  { id: 'day', name: 'День' },
];

const pad = (n) => String(n).padStart(2, '0');

const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/* Положение времени в сетке — в процентах, а не в пикселях.

   Так сетка тянется на всю доступную высоту, не оставляя пустой полосы
   снизу, и наоборот сжимается на низком экране. Фиксированная высота
   часа этого не позволяла: либо дыра внизу, либо обрезка.

   Значения прижаты к границам: событие вне рабочих часов иначе получило
   бы отрицательный отступ и уехало за пределы сетки, то есть просто
   пропало бы с экрана. */
const TOTAL_MIN = (HOURS.to - HOURS.from) * 60;

const offsetOf = (date) => {
  const minutes = (date.getHours() - HOURS.from) * 60 + date.getMinutes();
  return Math.max(0, Math.min(minutes / TOTAL_MIN, 1 - 60 / TOTAL_MIN)) * 100;
};

const SLOT_H = (60 / TOTAL_MIN) * 100;

export default function CalendarView({ deals, selectedId, query = '', onSelect, onBook }) {
  const [mode, setMode] = useState('week');
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));

  const events = useMemo(() => dealEvents(deals), [deals]);
  const now = new Date();

  /* Тот же приём, что на доске: карточка не прыгает на новое время,
     а доезжает до него. Ключ меняется, когда сдвинулся хоть один слот. */
  const gridRef = useRef(null);
  const flipKey = useMemo(
    () => `${mode}|${anchor.getTime()}|${events.map((e) => `${e.id}@${e.at.getTime()}`).join(',')}`,
    [mode, anchor, events]
  );
  useFlip(gridRef, flipKey);

  const shift = (delta) => {
    if (mode === 'month') {
      setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1));
    } else {
      setAnchor(addDays(anchor, delta * (mode === 'week' ? 7 : 1)));
    }
  };

  const title = useMemo(() => {
    if (mode === 'month') return `${MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`;
    if (mode === 'day') {
      return `${anchor.getDate()} ${MONTHS[anchor.getMonth()].toLowerCase()} ${anchor.getFullYear()}`;
    }
    const from = startOfWeek(anchor);
    const to = addDays(from, 6);
    return `${from.getDate()} ${MONTHS[from.getMonth()].toLowerCase()} — ${to.getDate()} ${MONTHS[to.getMonth()].toLowerCase()}`;
  }, [mode, anchor]);

  return (
    <div className="cal">
      <div className="cal-bar">
        <div className="cal-nav">
          <button className="dtp-nav" onClick={() => shift(-1)} aria-label="Назад">‹</button>
          <button className="btn-quiet" onClick={() => setAnchor(startOfDay(new Date()))}>
            Сегодня
          </button>
          <button className="dtp-nav" onClick={() => shift(1)} aria-label="Вперёд">›</button>
          <span className="cal-title">{title}</span>
        </div>

        <div className="segmented">
          {MODES.map((m) => (
            <button
              key={m.id}
              className={`segment${mode === m.id ? ' active' : ''}`}
              onClick={() => setMode(m.id)}
            >
              {m.name}
            </button>
          ))}
        </div>
      </div>

      {mode === 'month' ? (
        <MonthGrid
          gridRef={gridRef}
          anchor={anchor}
          events={events}
          now={now}
          selectedId={selectedId}
          query={query}
          onSelect={onSelect}
          onBook={onBook}
        />
      ) : (
        <TimeGrid
          gridRef={gridRef}
          query={query}
          days={
            mode === 'week'
              ? Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(anchor), i))
              : [anchor]
          }
          events={events}
          now={now}
          selectedId={selectedId}
          onSelect={onSelect}
          onBook={onBook}
        />
      )}
    </div>
  );
}

/* ─────────────────────────── МЕСЯЦ ─────────────────────────── */
/* Начало приёма при записи из месячной сетки.

   В месяце часа нет — есть только день, — поэтому берётся первый час
   рабочего дня. Точное время менеджер поправит в карточке клиента,
   а для записи «на четверг» этого достаточно. Сегодняшний день —
   исключение: ставить приём на девять утра, когда уже полдень,
   значит предлагать прошедшее время. */
const dayStart = (day, now = new Date()) => {
  const at = new Date(day);
  at.setHours(HOURS.from, 0, 0, 0);
  if (at.getTime() < now.getTime()) {
    at.setTime(now.getTime());
    at.setMinutes(at.getMinutes() < 30 ? 30 : 60, 0, 0);
  }
  return at;
};

/* Прошедший день записывать не на что */
const bookingPast = (day, now) => {
  const end = new Date(day);
  end.setHours(HOURS.to, 0, 0, 0);
  return end.getTime() < now.getTime();
};

function MonthGrid({ gridRef, anchor, events, now, selectedId, query, onSelect, onBook }) {
  const days = useMemo(() => monthGrid(anchor), [anchor]);

  return (
    <div className="cal-month">
      <div className="cal-wd-row">
        {WEEKDAYS.map((w) => (
          <span className="cal-wd" key={w}>{w}</span>
        ))}
      </div>

      <div className="cal-grid" ref={gridRef}>
        {days.map((day) => {
          const dayEvents = events.filter((e) => sameDay(e.at, day));
          const outside = day.getMonth() !== anchor.getMonth();
          const today = sameDay(day, now);

          return (
            <div
              className={`cal-cell${outside ? ' outside' : ''}${today ? ' today' : ''}`}
              key={day.toISOString()}
            >
              {/* Свободное место клетки — кнопка записи.

                  Лежит под карточками, поэтому клик по клиенту
                  открывает клиента, а клик по пустому месту заводит
                  нового. Прошедшие дни не предлагаются: назначить
                  приём задним числом всё равно нельзя. */}
              {onBook && !bookingPast(day, now) ? (
                <button
                  className="cal-slot"
                  title="Записать клиента на этот день"
                  onClick={() => onBook(dayStart(day))}
                />
              ) : null}

              <span className="cal-daynum">{day.getDate()}</span>

              <div className="cal-cell-body">
                {dayEvents.slice(0, 3).map((e) => (
                  <MiniCard
                    key={e.id}
                    event={e}
                    compact
                    active={e.deal.id === selectedId}
                    query={query}
                    onSelect={onSelect}
                  />
                ))}
                {dayEvents.length > 3 ? (
                  <span className="cal-more">ещё {dayEvents.length - 3}</span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─────────────────────── НЕДЕЛЯ И ДЕНЬ ─────────────────────── */
function TimeGrid({ gridRef, days, events, now, selectedId, query, onSelect, onBook }) {
  const hours = Array.from({ length: HOURS.to - HOURS.from }, (_, i) => HOURS.from + i);
  const nowVisible = now.getHours() >= HOURS.from && now.getHours() < HOURS.to;
  const nowTop = offsetOf(now);

  return (
    <div className="cal-time">
      <div className="cal-time-head">
        <span className="cal-gutter" />
        {days.map((day) => (
          <div className={`cal-col-head${sameDay(day, now) ? ' today' : ''}`} key={day.toISOString()}>
            <span className="cal-col-wd">{WEEKDAYS[(day.getDay() + 6) % 7]}</span>
            <span className="cal-col-day">{day.getDate()}</span>
          </div>
        ))}
      </div>

      <div className="cal-time-body" ref={gridRef}>
        <div className="cal-gutter">
          {hours.map((h) => (
            <span className="cal-hour" key={h}>
              {pad(h)}:00
            </span>
          ))}
        </div>

        {days.map((day) => {
          const dayEvents = events.filter((e) => sameDay(e.at, day));
          const placed = layoutDay(dayEvents);
          const today = sameDay(day, now);

          return (
            <div className={`cal-col${today ? ' today' : ''}`} key={day.toISOString()}>
              {hours.map((h) => (
                <span
                  className="cal-line"
                  style={{ top: `${((h - HOURS.from) / (HOURS.to - HOURS.from)) * 100}%` }}
                  key={h}
                />
              ))}

              {/* Часовые клетки для записи.

                  Мишень размером в час: попасть легко, не целясь.
                  Точные минуты — 00, 15, 30 или 45 — выбираются в окне
                  записи, где для них есть место и подписи.

                  Лежат под карточками: занятое время перекрыто
                  карточкой клиента, и промахнуться мимо свободного
                  нельзя. */}
              {onBook
                ? hours.map((h) => {
                    const at = new Date(day);
                    at.setHours(h, 0, 0, 0);
                    /* Час считается доступным, пока не кончился весь:
                       в 14:10 можно записать на 14:30 */
                    const endOfHour = new Date(at).setMinutes(59, 59, 999);
                    if (endOfHour < now.getTime()) return null;

                    const span = 100 / (HOURS.to - HOURS.from);
                    return (
                      <button
                        key={`slot-${h}`}
                        className="cal-slot hour"
                        style={{ top: `${(h - HOURS.from) * span}%`, height: `${span}%` }}
                        title={`Записать клиента на ${pad(h)}:00 — минуты выберете в окне`}
                        onClick={() => onBook(at)}
                      />
                    );
                  })
                : null}

              {/* Линия текущего времени тянется через все дни, но на
                  сегодняшнем она толще и с кружком — иначе непонятно,
                  к какому дню относится «сейчас» */}
              {nowVisible ? (
                <span className={`cal-now${today ? ' active' : ''}`} style={{ top: `${nowTop}%` }}>
                  {today ? <span className="cal-now-dot" /> : null}
                </span>
              ) : null}

              {placed.map(({ event, column, total }) => (
                <MiniCard
                  key={event.id}
                  event={event}
                  active={event.deal.id === selectedId}
                  query={query}
                  onSelect={onSelect}
                  style={{
                    top: `${offsetOf(event.at)}%`,
                    height: `calc(${SLOT_H}% - 4px)`,
                    left: `${(column / total) * 100}%`,
                    width: `${100 / total}%`,
                  }}
                />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ─────────────────────── МИНИ-КАРТОЧКА ─────────────────────── */
function MiniCard({ event, active, compact, style, query = '', onSelect }) {
  const { deal, kind, at, label } = event;
  const meta = EVENT_KINDS[kind];
  const done = kind === 'sold' || kind === 'lost';

  return (
    <button
      data-flip-id={deal.id}
      className={[
        'cal-card',
        active && 'active',
        compact && 'compact',
        // Та же метка, что на доске: с клиентом недавно работали
        !deal.seen && 'unseen',
        done && `done ${kind}`,
        query && !matchesQuery(deal, query) && 'dimmed',
        deal.debtDeadline && 'debt',
      ].filter(Boolean).join(' ')}
      style={{ ...style, '--kind-color': meta.color }}
      onClick={() => onSelect(deal.id)}
      title={`${label} · ${hhmm(at)} · ${deal.name} · ${carLabel(deal)}`}
    >
      <span className="cal-card-top">
        <span className="cal-card-time tnum">{hhmm(at)}</span>
        <span className="cal-card-name">{deal.name}</span>
        {!compact && !done ? <PriorityBars level={dealPriority(deal)} /> : null}
      </span>

      {!compact ? (
        <span className="cal-card-meta">
          <span className="cal-card-car">{deal.car}</span>
          <span className="cal-card-status">{label}</span>
        </span>
      ) : null}
    </button>
  );
}
