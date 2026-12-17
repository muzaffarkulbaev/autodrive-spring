import { useEffect, useMemo, useRef, useState } from 'react';
import { IconCalendar, IconRefresh } from './Icon.jsx';
import Popover from './Popover.jsx';
import {
  PRESETS, formatRange, matchPreset, monthGrid, sameRange,
  startOfDay, startOfMonth, MONTHS_FULL,
} from '../lib/period.js';

/* Выбор периода отчёта.

   Одна кнопка вместо ряда переключателей. Ряд из пяти кнопок занимал
   треть шапки и всё равно покрывал только пять вариантов из бесконечного
   числа возможных; кнопка с датами показывает выбранное точнее и
   освобождает место.

   Внутри — два способа задать одно и то же: список готовых отрезков
   слева и календарь справа. Список закрывает девять запросов из десяти,
   календарь — оставшийся. */

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export default function PeriodPicker({ range, onChange, onReset, canReset }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef(null);

  /* Месяц в календаре открывается на начале выбранного периода, но живёт
     своей жизнью: пролистав к сентябрю и закрыв панель, пользователь
     ожидает увидеть сентябрь и в следующий раз.

     А вот когда период сменился снаружи — кнопкой сброса или пресетом, —
     календарь обязан переехать за ним. Без этого после сброса он
     оставался на месяце, открытом до сброса, и стрелка «вперёд» вела
     совсем не туда, куда ожидаешь. */
  const [view, setView] = useState(() => startOfMonth(range.from));

  useEffect(() => {
    setView(startOfMonth(range.from));
  }, [range.from]);

  /* Первый клик по дню запоминается здесь и ждёт второго. Пока ждёт,
     наведение на другой день показывает, каким получится отрезок —
     иначе выбор второй даты идёт вслепую */
  const [anchor, setAnchor] = useState(null);
  const [hoverDay, setHoverDay] = useState(null);

  const preset = useMemo(() => matchPreset(range), [range]);

  const viewDate = new Date(view);
  const days = useMemo(
    () => monthGrid(viewDate.getFullYear(), viewDate.getMonth()),
    [view] // eslint-disable-line react-hooks/exhaustive-deps
  );

  /* Отрезок, который сейчас подсвечивается. Пока идёт выбор — черновой,
     от первой отметки до дня под курсором; иначе настоящий период */
  const shown = useMemo(() => {
    if (anchor === null) return range;
    const other = hoverDay ?? anchor;
    return { from: Math.min(anchor, other), to: Math.max(anchor, other) };
  }, [anchor, hoverDay, range]);

  const apply = (next) => {
    setAnchor(null);
    setHoverDay(null);
    onChange(next);
  };

  const pickDay = (ms) => {
    if (anchor === null) {
      setAnchor(ms);
      setHoverDay(ms);
      return;
    }
    apply({ from: Math.min(anchor, ms), to: Math.max(anchor, ms) });
    setOpen(false);
  };

  const pickPreset = (p) => {
    const next = p.range(Date.now());
    setView(startOfMonth(next.from));
    apply(next);
    setOpen(false);
  };

  const shift = (months) => {
    const d = new Date(view);
    setView(new Date(d.getFullYear(), d.getMonth() + months, 1).getTime());
  };

  const close = () => {
    // Незавершённый выбор сбрасывается: одна отметка периодом не является
    setAnchor(null);
    setHoverDay(null);
    setOpen(false);
  };

  return (
    <div className="period">
      <button
        ref={btnRef}
        className={`period-btn${open ? ' open' : ''}`}
        onClick={() => setOpen((v) => !v)}
      >
        <IconCalendar />
        <span className="period-label tnum">{formatRange(range)}</span>
      </button>

      {/* Сброс появляется, только когда период сдвинут с текущего:
          кнопка, которая ничего не изменит, сбивает с толку */}
      {onReset ? (
        <button
          className="period-reset"
          title="Вернуть текущий период"
          disabled={!canReset}
          onClick={onReset}
        >
          <IconRefresh />
        </button>
      ) : null}

      <Popover anchorRef={btnRef} open={open} onClose={close} className="period-pop" width={452}>
        <div className="period-body">
          <div className="period-presets">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                className={`period-preset${preset === p.id ? ' active' : ''}`}
                onClick={() => pickPreset(p)}
              >
                {p.name}
              </button>
            ))}
          </div>

          <div className="period-cal">
            <div className="dtp-head">
              <button className="dtp-nav" onClick={() => shift(-1)} aria-label="Предыдущий месяц">‹</button>
              <span className="dtp-month">
                {MONTHS_FULL[viewDate.getMonth()]} {viewDate.getFullYear()}
              </span>
              <button className="dtp-nav" onClick={() => shift(1)} aria-label="Следующий месяц">›</button>
            </div>

            <div className="period-week">
              {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
            </div>

            <div className="period-days" onMouseLeave={() => anchor !== null && setHoverDay(anchor)}>
              {days.map((d) => {
                const ms = startOfDay(d.getTime());
                const inMonth = d.getMonth() === viewDate.getMonth();
                const from = startOfDay(shown.from);
                const to = startOfDay(shown.to);

                const edge = ms === from || ms === to;
                const inside = ms > from && ms < to;

                return (
                  <button
                    key={ms}
                    className={[
                      'period-day',
                      inMonth ? '' : 'out',
                      edge ? 'edge' : '',
                      inside ? 'inside' : '',
                      ms === from && ms !== to ? 'start' : '',
                      ms === to && ms !== from ? 'end' : '',
                    ].filter(Boolean).join(' ')}
                    onMouseEnter={() => anchor !== null && setHoverDay(ms)}
                    onClick={() => pickDay(ms)}
                  >
                    <span className="tnum">{d.getDate()}</span>
                  </button>
                );
              })}
            </div>

            <p className="period-hint">
              {anchor === null
                ? 'Выберите первый и последний день периода'
                : 'Теперь отметьте второй край'}
            </p>
          </div>
        </div>
      </Popover>
    </div>
  );
}

export { sameRange };
