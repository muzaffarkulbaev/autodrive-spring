import { useMemo, useRef, useState } from 'react';
import { IconCalendar } from './Icon.jsx';
import Popover from './Popover.jsx';

/* Выбор даты и времени.

   Написан свой, потому что нативный datetime-local рисуется браузером и
   не поддаётся стилизации: посреди тёмного интерфейса открывалась белая
   панель с системным синим акцентом. Здесь всё на наших токенах.

   Значение наружу отдаётся в том же формате, что у нативного поля
   (YYYY-MM-DDTHH:mm), поэтому вызывающий код не менялся. */

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

/* Часы салона. Нерабочее время убрано вовсе: назначать встречу на три
   ночи бессмысленно, а в календаре такая карточка всё равно прижимается
   к границе сетки и стоит не на своём месте. */
const WORK_HOURS = Array.from({ length: 12 }, (_, i) => 8 + i); // 08:00–19:00
const MINUTES = [0, 15, 30, 45];
const MONTHS = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

const pad = (n) => String(n).padStart(2, '0');

const parse = (value) => {
  const d = value ? new Date(value) : new Date();
  return Number.isNaN(+d) ? new Date() : d;
};

const toValue = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

const sameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Сетка месяца, начинающаяся с понедельника */
function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  // getDay(): воскресенье = 0, а неделя у нас начинается с понедельника
  const shift = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - shift);

  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

export default function DateTimePicker({ value, onChange, label, error }) {
  const [open, setOpen] = useState(false);
  const selected = useMemo(() => parse(value), [value]);
  const [view, setView] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));
  const fieldRef = useRef(null);

  const today = new Date();
  const days = useMemo(() => monthGrid(view.getFullYear(), view.getMonth()), [view]);

  const setDay = (d) => {
    const next = new Date(d);
    next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
    onChange(toValue(next));
  };

  const setTime = (hours, minutes) => {
    const next = new Date(selected);
    next.setHours(hours, minutes, 0, 0);
    onChange(toValue(next));
  };

  const shiftMonth = (delta) =>
    setView(new Date(view.getFullYear(), view.getMonth() + delta, 1));

  const display = `${selected.getDate()} ${MONTHS[selected.getMonth()].toLowerCase()} ${selected.getFullYear()}, ${pad(selected.getHours())}:${pad(selected.getMinutes())}`;

  return (
    <div className="dtp">
      {label ? <span className="login-label">{label}</span> : null}

      <button
        type="button"
        ref={fieldRef}
        className={`dtp-field${error ? ' invalid' : ''}`}
        onClick={() => setOpen((v) => !v)}
      >
        <IconCalendar width={14} height={14} />
        <span className="dtp-value">{display}</span>
      </button>

      {error ? <span className="field-error">{error}</span> : null}

      <Popover anchorRef={fieldRef} open={open} onClose={() => setOpen(false)} className="dtp-pop">
        <>
          <div className="dtp-cal">
            <div className="dtp-head">
              <button type="button" className="dtp-nav" onClick={() => shiftMonth(-1)} aria-label="Предыдущий месяц">‹</button>
              <span className="dtp-month">
                {MONTHS[view.getMonth()]} {view.getFullYear()}
              </span>
              <button type="button" className="dtp-nav" onClick={() => shiftMonth(1)} aria-label="Следующий месяц">›</button>
            </div>

            <div className="dtp-grid">
              {WEEKDAYS.map((w) => (
                <span className="dtp-wd" key={w}>{w}</span>
              ))}

              {days.map((d) => {
                const outside = d.getMonth() !== view.getMonth();
                const active = sameDay(d, selected);
                return (
                  <button
                    type="button"
                    key={d.toISOString()}
                    className={`dtp-day${outside ? ' outside' : ''}${active ? ' active' : ''}${sameDay(d, today) ? ' today' : ''}`}
                    onClick={() => setDay(d)}
                  >
                    {d.getDate()}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="dtp-time">
            <div className="dtp-time-block">
              <span className="dtp-time-label">Часы</span>
              {/* Сетка, а не полоса с прокруткой: горизонтальный список
                  мышью не листается, и часть часов оставалась недоступной */}
              <TimeGridPicker
                values={WORK_HOURS}
                current={selected.getHours()}
                onPick={(h) => setTime(h, selected.getMinutes())}
              />
            </div>
            <div className="dtp-time-block minutes">
              <span className="dtp-time-label">Минуты</span>
              <TimeGridPicker
                values={MINUTES}
                current={selected.getMinutes()}
                onPick={(m) => setTime(selected.getHours(), m)}
              />
            </div>
          </div>

          <div className="dtp-foot">
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                const next = new Date();
                next.setMinutes(next.getMinutes() < 30 ? 30 : 0, 0, 0);
                if (next.getMinutes() === 0) next.setHours(next.getHours() + 1);
                // Вне часов салона — переносим на ближайшее рабочее время
                const first = WORK_HOURS[0];
                const last = WORK_HOURS[WORK_HOURS.length - 1];
                if (next.getHours() < first) next.setHours(first, 0, 0, 0);
                if (next.getHours() > last) {
                  next.setDate(next.getDate() + 1);
                  next.setHours(first, 0, 0, 0);
                }
                onChange(toValue(next));
                setView(new Date(next.getFullYear(), next.getMonth(), 1));
              }}
            >
              Ближайшее время
            </button>
            <button type="button" className="btn-accent sm" onClick={() => setOpen(false)}>
              Готово
            </button>
          </div>
        </>
      </Popover>
    </div>
  );
}

function TimeGridPicker({ values, current, onPick }) {
  return (
    <div className="dtp-ticks">
      {values.map((v) => (
        <button
          type="button"
          key={v}
          className={`dtp-tick${v === current ? ' active' : ''}`}
          onClick={() => onPick(v)}
        >
          {pad(v)}
        </button>
      ))}
    </div>
  );
}
