import { useState } from 'react';
import { metrics } from '../features/dashboard/metrics.js';
import { BarList, Meter } from '../features/dashboard/charts.jsx';
import { STAGES, payName, LOST_REASONS } from '../data/model.js';
import PriorityBars from '../components/PriorityBars.jsx';
import {
  formatPriceFull, formatDate, initialsOf, dealStatus, keyDate,
} from '../features/deals/dealView.js';
import { dealPriority, isOverdue, dueAt } from '../features/deals/priority.js';
import { EMPTY_FILTERS } from '../features/deals/dealQuery.js';

/* Расшифровка метрики.

   Цифра на карточке отвечает «сколько», панель — «из чего сложилось».
   Без разбивки показатель остаётся числом, с которым нечего делать:
   тринадцать активных сделок — это много или мало, и где они стоят. */

export default function MetricDetails({ id, deals, onSelectDeal, onClients, onDeals }) {
  const metric = metrics(deals).find((m) => m.id === id);
  if (!metric) return null;

  const active = deals.filter((d) => !d.archived && d.stage !== 'sold' && d.stage !== 'lost');
  const sold = deals.filter((d) => d.stage === 'sold');
  const lost = deals.filter((d) => d.stage === 'lost');

  return (
    <div className="metric-details">
      <div className="metric-top">
        <div className="top-summary">
          <span className="top-summary-value tnum">
            {metric.value}
            {metric.unit}
          </span>
          <span className="top-summary-label">{metric.title.toLowerCase()}</span>
        </div>

        {/* Кнопка ведёт туда, где с этим списком можно работать:
            панель показывает срез, а не заменяет раздел */}
        {id === 'sold' && sold.length > 0 ? (
          <button
            className="btn-accent sm"
            onClick={() =>
              onClients?.({
                view: 'archived',
                filters: { ...EMPTY_FILTERS, stage: ['sold'] },
                sort: { id: 'date', dir: 'desc' },
              })
            }
          >
            Подробнее
          </button>
        ) : null}

        {id === 'active' && active.length > 0 ? (
          <button className="btn-accent sm" onClick={() => onDeals?.()}>
            Подробнее
          </button>
        ) : null}
      </div>

      {id === 'active' ? <ActiveList items={active} onSelectDeal={onSelectDeal} /> : null}
      {id === 'sold' ? <SoldList items={sold} onSelectDeal={onSelectDeal} /> : null}
      {id === 'kpi' ? <ConversionChart sold={sold} lost={lost} active={active} /> : null}
    </div>
  );
}

/* ─────────────────── АКТИВНЫЕ ─────────────────── */

/**
 * Все сделки в работе.
 *
 * Сначала — где они стоят: разбивка по этапам отвечает на вопрос «чем
 * я вообще занят». Затем сам список: строка раскрывается и показывает
 * этап, автомобиль и срок следующего шага.
 */
function ActiveList({ items, onSelectDeal }) {
  const [openId, setOpenId] = useState(null);

  if (items.length === 0) {
    return <p className="panel-empty">Сделок в работе нет.</p>;
  }

  const byStage = STAGES.filter((s) => s.id !== 'sold').map((s) => ({
    label: s.name,
    value: items.filter((d) => d.stage === s.id).length,
  }));

  const urgent = items.filter((d) => dealPriority(d) === 3).length;
  const overdue = items.filter((d) => isOverdue(d)).length;

  // Срочные наверх: список нужен, чтобы решить, кем заняться сейчас
  const sorted = [...items].sort(
    (a, b) => dealPriority(b) - dealPriority(a) || (dueAt(a) ?? 0) - (dueAt(b) ?? 0)
  );

  return (
    <>
      <div className="panel-card">
        <dl className="details-list">
          {byStage.map((r) => (
            <div className="details-row" key={r.label}>
              <dt>{r.label}</dt>
              <dd className="tnum">{r.value}</dd>
            </div>
          ))}
          <div className="details-row">
            <dt>Просрочено</dt>
            <dd className={`tnum${overdue ? ' cell-alarm' : ''}`}>{overdue}</dd>
          </div>
          <div className="details-row">
            <dt>Высокий приоритет</dt>
            <dd className="tnum">{urgent}</dd>
          </div>
        </dl>
      </div>

      <div className="panel-title">Кто в работе</div>

      <div className="sold-list">
        {sorted.map((deal) => {
          const open = deal.id === openId;
          const status = dealStatus(deal);
          const date = keyDate(deal);

          return (
            <div className={`sold-item${open ? ' open' : ''}`} key={deal.id}>
              <button className="sold-row" onClick={() => setOpenId(open ? null : deal.id)}>
                <span className="avatar sm">{initialsOf(deal.name)}</span>
                <span className="sold-name">{deal.name}</span>
                <PriorityBars level={dealPriority(deal)} />
                <span className="sold-chevron" aria-hidden="true">{open ? '▴' : '▾'}</span>
              </button>

              {open ? (
                <div className="sold-body">
                  <dl className="details-list">
                    <div className="details-row">
                      <dt>Этап</dt>
                      <dd>{status.text}</dd>
                    </div>
                    <div className="details-row">
                      <dt>Автомобиль</dt>
                      <dd>{deal.trim ? `${deal.car} · ${deal.trim}` : `${deal.car} · интерес`}</dd>
                    </div>
                    <div className="details-row">
                      <dt>Срок</dt>
                      <dd className={isOverdue(deal) ? 'cell-alarm' : undefined}>
                        {formatDate(date.value, date.time)}
                      </dd>
                    </div>
                    {deal.price ? (
                      <div className="details-row">
                        <dt>Сумма</dt>
                        <dd className="tnum">{formatPriceFull(deal.price)}</dd>
                      </div>
                    ) : null}
                  </dl>

                  <button className="link-btn sm" onClick={() => onSelectDeal?.(deal.id)}>
                    Открыть карточку
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ─────────────────── УСПЕШНЫЕ ─────────────────── */

/**
 * Список закрытых продаж.
 *
 * Строка раскрывается вниз и показывает то, чего нет в самой строке:
 * чем и когда рассчитались. Открывать ради этого карточку сделки —
 * лишний шаг, а держать всё в строке негде.
 */
function SoldList({ items, onSelectDeal }) {
  const [openId, setOpenId] = useState(null);
  const revenue = items.reduce((sum, d) => sum + (d.price ?? 0), 0);

  if (items.length === 0) {
    return <p className="panel-empty">Успешных сделок пока нет.</p>;
  }

  return (
    <>
      {/* Показатели в блоке с фоном, а не простым списком: иначе цифры
          сливаются с остальным текстом панели */}
      <div className="panel-card">
        <dl className="details-list">
          <div className="details-row">
            <dt>Выручка</dt>
            <dd className="tnum">{formatPriceFull(revenue)}</dd>
          </div>
          <div className="details-row">
            <dt>Средний чек</dt>
            <dd className="tnum">{formatPriceFull(Math.round(revenue / items.length))}</dd>
          </div>
        </dl>
      </div>

      <div className="panel-title">Кто купил</div>

      <div className="sold-list">
        {items.map((deal) => {
          const open = deal.id === openId;
          const plan = deal.finTerm ? `${deal.finTerm} мес, взнос ${deal.finDown}%` : null;

          return (
            <div className={`sold-item${open ? ' open' : ''}`} key={deal.id}>
              <button className="sold-row" onClick={() => setOpenId(open ? null : deal.id)}>
                <span className="avatar sm">{initialsOf(deal.name)}</span>
                <span className="sold-name">{deal.name}</span>
                <span className="sold-price tnum">{formatPriceFull(deal.price)}</span>
                <span className="sold-chevron" aria-hidden="true">{open ? '▴' : '▾'}</span>
              </button>

              {open ? (
                <div className="sold-body">
                  <dl className="details-list">
                    <div className="details-row">
                      <dt>Оплата</dt>
                      <dd>{deal.paymentType ? payName(deal.paymentType) : '—'}</dd>
                    </div>
                    {plan ? (
                      <div className="details-row">
                        <dt>Условия</dt>
                        <dd>{plan}</dd>
                      </div>
                    ) : null}
                    <div className="details-row">
                      <dt>Выдан</dt>
                      <dd>{formatDate(deal.soldAt ?? deal.createdAt, true)}</dd>
                    </div>
                    <div className="details-row">
                      <dt>Автомобиль</dt>
                      <dd>{deal.car}{deal.trim ? ` · ${deal.trim}` : ''}</dd>
                    </div>
                  </dl>

                  <button className="link-btn sm" onClick={() => onSelectDeal?.(deal.id)}>
                    Открыть карточку
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ─────────────────── КОНВЕРСИЯ ─────────────────── */

/**
 * Продажи против отказов.
 *
 * Конверсия в процентах не говорит, из чего она сложилась: 70% при
 * десяти сделках и при сотне — разговор о разном. Диаграмма показывает
 * объём, а подписи под ней — что именно считается.
 *
 * Долей три, а не две. Пока конверсия считалась от закрытых сделок,
 * сделки в работе в расчёт не входили вовсе, и показатель держался
 * под девяносто процентов — отказы редки, а всё живое оставалось
 * за скобками. Теперь знаменатель — все заявки, и панель обязана
 * показать третью часть: тех, кто ещё ничем не кончился.
 */
function ConversionChart({ sold, lost, active }) {
  const total = sold.length + lost.length + active.length;

  if (total === 0) {
    return <p className="panel-empty">Заявок пока нет — конверсию считать не из чего.</p>;
  }

  /* Справочник целиком, а не только встретившиеся причины.

     Порядок фиксированный — по справочнику, а не по убыванию: при
     каждом новом отказе строки бы перескакивали местами, и глазу
     пришлось бы заново искать нужную. Длина полосы и так показывает,
     что чаще.

     «Без причины» добавляется только если такие записи есть: строка
     с нулём здесь не значит ничего, в отличие от настоящей причины. */
  const counted = {};
  for (const d of lost) {
    const key = d.lostReason ?? 'Без причины';
    counted[key] = (counted[key] ?? 0) + 1;
  }

  const reasonRows = [
    ...LOST_REASONS.map((name) => ({ key: name, name, count: counted[name] ?? 0 })),
    ...(counted['Без причины']
      ? [{ key: 'none', name: 'Без причины', count: counted['Без причины'] }]
      : []),
  ];

  return (
    <>
      {/* Полоса, а не кольцо.

          Долей здесь ровно две, и вторая полностью определена первой:
          отказы — это всё, что не продажи. Кольцо рисовало бы одно
          число двумя секторами и занимало под это половину панели,
          хотя ниже ждёт разбор причин — то, ради чего сюда и заходят. */}
      <div className="panel-card conversion-card">
        {/* Процент уже стоит в шапке панели крупным числом, поэтому
            полоса его не повторяет: она добавляет то, чего в шапке
            нет — соотношение и из чего оно сложилось */}
        <Meter
          value={(sold.length / total) * 100}
          showValue={false}
          parts={[
            { name: 'продано', count: sold.length },
            { name: 'отказы', count: lost.length },
            { name: 'в работе', count: active.length },
          ]}
        />
      </div>

      <p className="conversion-note">
        Считается от всех заявок — их {total}. Сделки в работе стоят в знаменателе
        наравне с закрытыми: клиент, который ещё не купил, — это и есть непройденная
        часть пути, а не исключение из расчёта.
      </p>

      {lost.length > 0 ? (
        <>
          <div className="panel-title">Почему отказались</div>
          <div className="panel-card">
            {/* Проценты считаются от числа отказов, а не от всех закрытых
                сделок: вопрос здесь «из-за чего срывается», и продажи
                в знаменателе только размывали бы картину */}
            <BarList items={reasonRows} total={lost.length} tone="danger" />
          </div>
        </>
      ) : null}
    </>
  );
}
