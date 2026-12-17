import { useMemo, useState } from 'react';
import { Sparkline } from './charts.jsx';
import PriorityBars from '../../components/PriorityBars.jsx';
import { dealPriority } from '../deals/priority.js';
import { formatDate, initialsOf } from '../deals/dealView.js';
import { IconDeals, IconCheck, IconChart, IconStar } from '../../components/Icon.jsx';

/* Блоки дашборда. */

/* ─────────────────── МЕТРИКА ─────────────────── */

export function MetricCard({ metric, active, onSelect }) {
  const MetricIcon = { active: IconDeals, sold: IconCheck, kpi: IconChart, rating: IconStar }[metric.id];
  const up = metric.trend > 0;
  const flat = metric.trend === 0;
  const tone = metric.id === 'kpi' ? 'accent' : up ? 'success' : 'danger';

  /* Изменение бывает двух родов. У штук и процентов это доля — «+12%»
     отвечает на «насколько выросло». У рейтинга доля бессмысленна:
     шкала начинается не с нуля, и тот же процент означает разное на
     разных участках, — поэтому там изменение печатается в баллах,
     в тех же единицах, что и само число. */
  const points = metric.trendUnit === 'points';
  const delta = points
    ? Math.abs(metric.trend).toFixed(1).replace('.', ',')
    : `${Math.abs(metric.trend)}%`;

  return (
    <button
      className={`metric${active ? ' active' : ''}`}
      onClick={() => onSelect(metric.id)}
      aria-pressed={active}
    >
      <span className="metric-heading">
        <span className={`metric-glyph metric-glyph-${metric.id}`}><MetricIcon /></span>
        <span className="metric-title">{metric.title}</span>
      </span>

      <span className="metric-value tnum">
        {metric.value}
        {metric.unit ? <span className="metric-unit">{metric.unit}</span> : null}
      </span>

      {/* Линия без заливки и осей, как в Operate: показывает форму
          двух недель, цифра стоит выше */}
      <Sparkline series={metric.series} tone={tone} />

      <span className="metric-foot">
        {!flat ? (
          <span className={`metric-trend ${up ? 'up' : 'down'}`}>
            {up ? '+' : '−'}{delta}
          </span>
        ) : null}
        <span className="metric-note">{metric.note}</span>
      </span>
    </button>
  );
}

/* ─────────────────── КАЛЕНДАРЬ ─────────────────── */

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
/* Рабочий день салона: с восьми до девятнадцати включительно.

   Раньше сетка шла с девяти и обрывалась на восемнадцати — граница
   to не включалась. Утренние записи в восемь показать было негде,
   а встреча на девятнадцать ноль-ноль не попадала в расписание,
   хотя салон в это время ещё работает. */
const HOURS = { from: 8, to: 19 };

/* Час уже прошёл — записывать в него нечего */
/* Час закрыт, только когда кончился весь: в 14:10 на 14:30
   записать ещё можно */
const hourPassed = (day, hour, now = new Date()) => {
  const at = new Date(day);
  at.setHours(hour, 59, 59, 999);
  return at.getTime() < now.getTime();
};

const sameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/**
 * Календарь-виджет: неделя и расписание выбранного дня.
 *
 * Устроен как календарь в разделе сделок, но короче — только один день
 * и часы приёма. Неделя всегда начинается с понедельника, а не с
 * сегодняшнего дня: иначе привычный порядок дней ломается и найти
 * нужную дату глазами труднее.
 */
export function CalendarWidget({ meetings, selectedId, onSelect, onBook }) {
  const today = new Date();
  const [picked, setPicked] = useState(() => new Date(today));

  const week = useMemo(() => {
    const start = new Date(picked);
    start.setDate(picked.getDate() - ((picked.getDay() + 6) % 7));
    start.setHours(0, 0, 0, 0);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [picked]);

  const dayItems = meetings.filter((m) => sameDay(m.at, picked));
  const hours = Array.from({ length: HOURS.to - HOURS.from + 1 }, (_, i) => HOURS.from + i);

  const shiftWeek = (delta) => {
    const next = new Date(picked);
    next.setDate(picked.getDate() + delta * 7);
    setPicked(next);
  };

  return (
    <div className="card widget-calendar">
      <div className="card-head">
        <span className="card-title">Расписание</span>
        <div className="cal-nav">
          <button className="dtp-nav" onClick={() => shiftWeek(-1)} aria-label="Предыдущая неделя">‹</button>
          <button className="link-btn sm" onClick={() => setPicked(new Date())}>Сегодня</button>
          <button className="dtp-nav" onClick={() => shiftWeek(1)} aria-label="Следующая неделя">›</button>
        </div>
      </div>

      <div className="week-strip">
        {week.map((d, i) => {
          const count = meetings.filter((m) => sameDay(m.at, d)).length;
          return (
            <button
              className={`week-day${sameDay(d, picked) ? ' picked' : ''}${sameDay(d, today) ? ' today' : ''}`}
              key={d.toISOString()}
              onClick={() => setPicked(d)}
            >
              <span className="week-wd">{WEEKDAYS[i]}</span>
              <span className="week-num tnum">{d.getDate()}</span>
              <span className={`week-dot${count ? ' on' : ''}`} />
            </button>
          );
        })}
      </div>

      <div className="day-grid">
        {dayItems.length === 0 ? <p className="day-empty">На этот день записей нет</p> : null}

        {/* Часы рисуются всегда: иначе пустой день схлопывает карточку
            и раскладка дашборда скачет при каждом переключении */}
        {hours.map((h) => {
            const inHour = dayItems.filter((m) => m.at.getHours() === h);
            return (
              <div className="day-row" key={h}>
                <span className="day-hour tnum">{String(h).padStart(2, '0')}:00</span>
                <div className="day-slot">
                  {/* Свободный час — мишень для записи. Лежит под
                      карточками, поэтому занятое время кликом
                      не перехватывается, а прошедшие часы
                      не предлагаются вовсе. Точные минуты выбираются
                      в окне записи. */}
                  {onBook && !hourPassed(picked, h) ? (
                    <button
                      className="day-book"
                      title={`Записать клиента на ${String(h).padStart(2, '0')}:00 — минуты выберете в окне`}
                      onClick={() => {
                        const at = new Date(picked);
                        at.setHours(h, 0, 0, 0);
                        onBook(at);
                      }}
                    />
                  ) : null}

                  {/* Красная черта — «сейчас». Всё, что выше неё, уже
                      прошло и для записи закрыто; ниже можно ставить
                      приём. Без неё граница доступного времени была
                      невидимой: часы просто переставали отзываться
                      на курсор, и это выглядело как поломка. */}
                  {sameDay(picked, today) && h === today.getHours() ? (
                    <span
                      className="day-now"
                      style={{ top: `${(today.getMinutes() / 60) * 100}%` }}
                    />
                  ) : null}
                  {inHour.map(({ deal, at }) => (
                    <button
                      key={deal.id}
                      className={`day-card${deal.id === selectedId ? ' active' : ''}${deal.seen ? '' : ' unseen'}`}
                      onClick={() => onSelect(deal.id)}
                    >
                      <span className="day-card-time tnum">
                        {String(at.getHours()).padStart(2, '0')}:{String(at.getMinutes()).padStart(2, '0')}
                      </span>
                      <span className="day-card-name">{deal.name}</span>
                      <span className="day-card-kind">{deal.stage === 'td' ? 'тест-драйв' : 'встреча'}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
        })}
      </div>
    </div>
  );
}

/* ─────────────────── СПИСОК КЛИЕНТОВ ─────────────────── */

/**
 * Блок «новые заявки» или «встречи».
 *
 * Высота фиксирована, длинный список прокручивается внутри: иначе блок
 * растёт вместе с числом клиентов и ломает раскладку дашборда.
 */
/** Что именно за визит: без пометки «21 авг, 14:00» ничего не говорит */
const visitKind = (deal) => {
  if (deal.stage === 'td') return 'тест-драйв';
  if (deal.stage === 'meeting') return 'встреча';
  return 'выдача';
};

export function ListBlock({ title, items, empty, selectedId, onSelect, onMore }) {
  return (
    <div className="card">
      <div className="card-head">
        <span className="card-title">
          {title}
          <span className="card-count tnum">{items.length}</span>
        </span>
        <button className="link-btn sm" onClick={onMore}>Подробнее</button>
      </div>

      <div className="widget-list scrollable">
        {items.length === 0 ? (
          <p className="widget-empty">{empty}</p>
        ) : (
          items.map((entry) => {
            const deal = entry.deal ?? entry;
            const at = entry.at ?? null;

            return (
              <button
                key={deal.id}
                /* Тип визита ушёл в цвет полоски слева, а не в текст:
                   блок и так называет, кто в нём, и повторять это
                   в каждой строке значило отбирать место у имени */
                className={[
                  'widget-row',
                  deal.id === selectedId && 'active',
                  !deal.seen && 'unseen',
                  at && `kind-${deal.stage}`,
                ].filter(Boolean).join(' ')}
                onClick={() => onSelect(deal.id)}
                title={at ? visitKind(deal) : 'новая заявка'}
              >
                <span className="avatar sm">{initialsOf(deal.name)}</span>
                <span className="widget-name">{deal.name}</span>
                <PriorityBars level={dealPriority(deal)} />
                <span className="widget-when">
                  {at ? formatDate(at, true) : formatDate(deal.createdAt)}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
