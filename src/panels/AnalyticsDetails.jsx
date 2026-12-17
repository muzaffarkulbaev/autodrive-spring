import { dealsOf, closedAt, byReason } from '../features/analytics/analytics.js';
import { formatRange } from '../lib/period.js';
import { stageName } from '../data/model.js';
import { BarList } from '../features/dashboard/charts.jsx';
import CarPhoto from '../components/CarPhoto.jsx';
import { findModel, priceFrom } from '../data/catalog.js';
import {
  formatPriceFull, formatDate, initialsOf, dealStatus,
} from '../features/deals/dealView.js';

/* Расшифровка элемента аналитики.

   Одна панель на все блоки раздела, а не своя на каждый. Ответ везде
   один и тот же — «какие именно сделки за этим стоят», — и семь почти
   одинаковых панелей разошлись бы между собой с первой правкой.

   Панель получает описание выбора (вид и ключ), а не готовый список:
   тогда при смене периода она пересчитывается сама и не может показать
   сделки из отрезка, который уже не выбран. */

/* По какой дате отобран срез — по ней же и подписан.

   Иначе в списке заявок из источника стояли даты будущих выдач: сделка
   ещё в работе, и «дата закрытия» у неё — последнее событие таймлайна,
   к отбору отношения не имеющее. */
const BY_CREATED = new Set(['stage', 'source', 'pipeline']);

const HINT = {
  stage: 'Сделки, дошедшие до этого шага. Отбор по дате заявки: важно, когда клиент пришёл.',
  source: 'Заявки, пришедшие из этого источника за период.',
  reason: 'Сделки, закрытые с этой причиной отказа.',
  model: 'Проданные автомобили этой модели за период.',
  day: 'Продажи, закрытые в этой точке графика.',
  conversion: 'Заявки периода — из них и считается конверсия.',
  pipeline: 'Сделки, которые сейчас стоят на этом шаге воронки.',
};

export default function AnalyticsDetails({ insight, own, salon, onSelectDeal }) {
  const range = insight.range;
  const items = dealsOf(insight, { own, salon, range });
  const dateOf = BY_CREATED.has(insight.kind) ? (d) => d.createdAt : closedAt;

  const sold = items.filter((d) => d.stage === 'sold');
  const lost = items.filter((d) => d.stage === 'lost');
  const revenue = sold.reduce((sum, d) => sum + (d.price ?? 0), 0);
  const isConversion = insight.kind === 'conversion' && insight.key === 'all';

  /* Разбор модели показывает саму машину, а не только список сделок.

     «Продали две Tang» — это ответ на вопрос счётчика, но не на вопрос
     читателя: он смотрит на строку в топе, чтобы понять, что за модель
     его кормит. Поэтому сверху снимок и цена, затем характеристики,
     и только потом — кто её купил. Порядок именно такой: сначала
     предмет, потом его показатели, потом люди. */
  const car = insight.kind === 'model' ? findModel(insight.key) : null;

  return (
    <div className="metric-details">
      <div className="metric-top">
        <div className="top-summary">
          <span className="top-summary-value tnum">{items.length}</span>
          <span className="top-summary-label">
            {/* Склонение считается, а не берётся из шаблона: «5 сделка»
                в панели читается как недоделанный интерфейс */}
            {items.length % 10 === 1 && items.length % 100 !== 11
              ? 'сделка'
              : [2, 3, 4].includes(items.length % 10) && ![12, 13, 14].includes(items.length % 100)
                ? 'сделки'
                : 'сделок'}
          </span>
        </div>
      </div>

      <div className="panel-title">{insight.title}</div>
      <p className="conversion-note">{formatRange(range)} · {HINT[insight.kind] ?? ''}</p>

      {car ? (
        <>
          <div className="insight-car" key={car.model}>
            <CarPhoto photoKey={car.photoKey} model={car.model} className="deal-car-photo" />
            <span className="insight-car-name">BYD {car.model}</span>
            <span className="insight-car-price tnum">от {formatPriceFull(priceFrom(car.model))}</span>
          </div>

          <div className="panel-title">Характеристики</div>
          <div className="panel-card">
            <dl className="details-list">
              {Object.entries(car.specs).map(([k, v]) => (
                <div className="details-row" key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </>
      ) : null}

      {/* Причины отказов.

          Раньше они занимали на странице целую ячейку сетки и при двух
          отказах показывали четыре нулевые строки и «50%» на одной
          сделке. Место это не окупало: причина отказа — не показатель,
          за которым следят каждый день, а разбор, к которому приходят
          с вопросом «почему не купили». Вопрос этот задаёт конверсия,
          поэтому разбор и стоит здесь, в одном клике от неё.

          Справочник показывается целиком, вместе с нулями: отсутствие
          причины само по себе вывод — «на цену никто не жаловался».
          А вот проценты при двух отказах врут, поэтому доли считаются
          только когда отказов набралось хотя бы пять. */}
      {isConversion && lost.length > 0 ? (
        <>
          <div className="panel-title">Почему не купили</div>
          <div className="panel-card">
            <BarList
              items={byReason(lost)}
              total={lost.length}
              tone="danger"
              showShare={lost.length >= 5}
            />
          </div>
        </>
      ) : null}

      {sold.length > 0 ? (
        <div className="panel-card">
          <dl className="details-list">
            <div className="details-row">
              <dt>Продано</dt>
              <dd className="tnum">{sold.length}</dd>
            </div>
            <div className="details-row">
              <dt>Выручка</dt>
              <dd className="tnum">{formatPriceFull(revenue)}</dd>
            </div>
            <div className="details-row">
              <dt>Средний чек</dt>
              <dd className="tnum">{formatPriceFull(Math.round(revenue / sold.length))}</dd>
            </div>
          </dl>
        </div>
      ) : null}

      {items.length === 0 ? (
        <p className="panel-empty">За выбранный период таких сделок нет.</p>
      ) : (
        <>
          <div className="panel-title">{car ? 'Кто покупал' : 'Кто это'}</div>
          <div className="insight-list">
            {/* Свежие сверху: при разборе периода сначала смотрят,
                что было недавно */}
            {[...items]
              .sort((a, b) => dateOf(b) - dateOf(a))
              .map((deal) => (
                <button
                  key={deal.id}
                  className="insight-row"
                  onClick={() => onSelectDeal?.(deal.id)}
                >
                  <span className="avatar sm">{initialsOf(deal.name)}</span>
                  <span className="insight-main">
                    <span className="insight-name">{deal.name}</span>
                    <span className="insight-sub">
                      {deal.car}
                      {deal.stage === 'lost' ? ` · ${deal.lostReason ?? stageName('lost')}` : ''}
                    </span>
                  </span>
                  <span className="insight-side">
                    {/* Статус здесь такой же, как в списках: проданная
                        сделка обязана выделяться и в разборе — иначе
                        в списке покупателей не видно, кто уже забрал
                        машину, а кто ещё в работе */}
                    <span className={`insight-status tone-${dealStatus(deal).tone}`}>
                      {dealStatus(deal).text}
                    </span>
                    <span className="insight-date tnum">{formatDate(dateOf(deal))}</span>
                  </span>
                </button>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
