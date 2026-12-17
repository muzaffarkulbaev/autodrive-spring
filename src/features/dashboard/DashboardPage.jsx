import { useMemo, useState } from 'react';
import { AreaChart, Donut } from './charts.jsx';
import { MetricCard, CalendarWidget, ListBlock } from './blocks.jsx';
import { metrics, revenueSeries, topModels, newLeads, upcomingMeetings } from './metrics.js';
import PeriodPicker from '../../components/PeriodPicker.jsx';
import { defaultRange, sameRange } from '../../lib/period.js';
import { roundShares } from '../../lib/percent.js';
import { can } from '../../lib/nav.js';
import { createMeetingDeal } from '../deals/actions.js';
import NewDealModal from '../deals/NewDealModal.jsx';
import { store } from '../../store/useStore.js';

/* Дашборд.

   Показатели считаются по сделкам менеджера, а топ моделей — по всему
   салону: это справка о спросе, а не личная метрика, и по пяти
   собственным продажам её строить бессмысленно. */

const formatSum = (v) =>
  v >= 1e9 ? `${(v / 1e9).toFixed(2).replace('.', ',')} млрд` : `${Math.round(v / 1e6)} млн`;

export default function DashboardPage({ user, deals, allDeals, selection, onSelect, onFlash }) {
  /* Период графика выручки. Считается один раз при монтировании, а не
     держится константой: приложение может быть открыто через полночь
     или через смену месяца */
  const [range, setRange] = useState(() => defaultRange());
  const [hoverSlice, setHoverSlice] = useState(null);

  /* Запись клиента прямо из виджета расписания. Час выбирается кликом
     по свободной строке, дальше открывается та же модалка, что и в
     разделе сделок, — с уже проставленным временем приёма. */
  const [slot, setSlot] = useState(null);
  const canBook = can(user.role, 'canBookSlot');

  const book = async (form, when) => {
    const deal = createMeetingDeal(form, user, (when ?? slot).toISOString());
    try {
      const saved = await store.addDeal(deal);
      setSlot(null);
      onSelect({ type: 'deal', id: saved.id });
    } catch (error) {
      window.alert(error.message || 'Не удалось создать запись');
    }
  };

  const cards = useMemo(() => metrics(deals), [deals]);
  const revenue = useMemo(() => revenueSeries(deals, range), [deals, range]);

  /* Сброс возвращает текущий месяц. Кнопка гаснет, когда период уже
     текущий: нажимать её тогда незачем */
  const atDefault = sameRange(range, defaultRange());
  const top = useMemo(() => topModels(allDeals ?? deals), [allDeals, deals]);

  /* Кольцо обязано замыкаться.

     Доли считаются от всех продаж, а показываются только пять моделей
     из одиннадцати — без остатка кольцо покрывало примерно две трети
     окружности, и диаграмма выглядела недорисованной: в центре стояло
     «21 продано», а секторы объясняли тринадцать. Остаток отвечает
     на вопрос «где ещё восемь» и не притворяется моделью — он серый
     и не открывается по клику. */
  const slices = useMemo(() => {
    const restCount = top.rest.reduce((sum, r) => sum + r.count, 0);
    if (restCount === 0) return top.top;

    return [
      ...top.top,
      {
        model: 'Прочие',
        count: restCount,
        share: top.total ? (restCount / top.total) * 100 : 0,
        tone: 'rest',
        pickable: false,
      },
    ];
  }, [top]);

  /* Проценты в легенде обязаны складываться в сто: читатель их
     складывает, и 101% выглядит как ошибка расчёта */
  const percents = useMemo(() => roundShares(slices.map((s) => s.share)), [slices]);
  const leads = useMemo(() => newLeads(deals), [deals]);
  const meetings = useMemo(() => upcomingMeetings(deals), [deals]);

  const selectedId = selection?.type === 'deal' ? selection.id : null;
  const pickDeal = (id) => onSelect({ type: 'deal', id });
  const activeMetric = selection?.type === 'metric' ? selection.id : null;

  return (
    <div className="page dashboard">
      <div className="dash-grid">
        <div className="dash-metrics">
          {cards.map((m) => (
            <MetricCard
              key={m.id}
              metric={m}
              /* Рейтинг открывает не разбор показателя, а те же отзывы,
                 что и карточка в аналитике: вопрос «из чего сложился
                 балл» один, и двух разных ответов на него быть не
                 должно */
              active={m.id === 'rating' ? selection?.type === 'rating' : activeMetric === m.id}
              onSelect={(id) =>
                onSelect(id === 'rating'
                  ? { type: 'rating', managerId: null }
                  : { type: 'metric', id })}
            />
          ))}
        </div>

        <div className="dash-calendar">
          <CalendarWidget
            meetings={meetings}
            selectedId={selectedId}
            onSelect={pickDeal}
            onBook={canBook ? setSlot : undefined}
          />
        </div>

        <div className="dash-revenue card">
          <div className="card-head">
            <div>
              <span className="card-title">Выручка</span>

              <div className="revenue-figures">
                <div className="revenue-sum tnum">
                  {formatSum(revenue.total)}
                  <span className="revenue-unit">сум</span>
                </div>

                {/* Сравнение показываем, только когда есть с чем сравнивать:
                    у периода «Всё» предыдущего отрезка нет, а рост от нуля
                    даёт бесконечный процент */}
                {revenue.change !== null && revenue.compare ? (
                  <span className={`revenue-delta ${revenue.change >= 0 ? 'up' : 'down'}`}>
                    <b className="tnum">
                      {revenue.change >= 0 ? '+' : '−'}
                      {Math.abs(Math.round(revenue.change))}%
                    </b>{' '}
                    {revenue.compare}
                  </span>
                ) : null}
              </div>
            </div>

            <PeriodPicker
              range={range}
              onChange={setRange}
              onReset={() => setRange(defaultRange())}
              canReset={!atDefault}
            />
          </div>

          {/* Ключ пересчитывается по границам периода: другой отрезок —
              другие данные, и график появляется заново, а не перетекает */}
          <AreaChart
            points={revenue.points}
            step={revenue.step}
            future={revenue.future}
            periodKey={`${range.from}-${range.to}`}
          />
        </div>

        {/* Кликается вся карточка, а не отдельные модели: наведение на
            диаграмму и легенду только подсвечивает долю, а открывает
            расшифровку любой клик по блоку */}
        <div
          className={`dash-top card clickable${selection?.type === 'top' ? ' active' : ''}`}
          role="button"
          tabIndex={0}
          /* Клик по пустому месту карточки открывает и закрывает панель.
             Клики по диаграмме и строкам списка выбирают модель — они
             останавливают всплытие, иначе панель закрывалась бы сразу
             после выбора */
          /* Закрытие считаем явно, а не через «повторный выбор»: после
             клика по модели выбор уже другой, и обычное переключение
             панель бы не закрыло */
          onClick={() => onSelect(selection?.type === 'top' ? null : { type: 'top' })}
          onKeyDown={(e) =>
            e.key === 'Enter' && onSelect(selection?.type === 'top' ? null : { type: 'top' })
          }
        >
          <div className="card-head">
            <span className="card-title">Топ-5 моделей салона</span>
            <span className="card-note">{top.total} продано</span>
          </div>

          <div className="top-body">
            {/* Рейтинг, а не набор равноправных категорий: кольцо
                отвечает на вопрос «каких машин продали больше», и
                цвет здесь означает место, а не модель */}
            <Donut
              items={slices}
              total={top.total}
              label="Доли проданных моделей"
              activeIndex={hoverSlice}
              onHover={setHoverSlice}
              onPick={(model) => onSelect({ type: 'top', model, flash: true })}
            />

            <div className="top-legend">
              {slices.map((item, i) => (
                <div
                  key={item.model}
                  className={`legend-row${item.pickable === false ? ' rest' : ' pickable'}${
                    hoverSlice === i ? ' active' : ''
                  }`}
                  onMouseEnter={() => setHoverSlice(i)}
                  onMouseLeave={() => setHoverSlice(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (item.pickable === false) return;
                    onSelect({ type: 'top', model: item.model, flash: true });
                  }}
                >
                  <span
                    className="legend-fill"
                    aria-hidden="true"
                    style={{ width: `${Math.max(percents[i], 2)}%` }}
                  />
                  <span
                    className={`legend-dot tone-${item.tone ?? Math.min(i + 1, 5)}`}
                  />
                  <span className="legend-name">{item.model}</span>
                  <span className="legend-count tnum">{item.count}</span>
                  <span className="legend-share tnum">{percents[i]}%</span>
                </div>
              ))}
              {top.top.length === 0 ? <p className="widget-empty">Продаж пока нет</p> : null}
            </div>
          </div>
        </div>

        <div className="dash-leads">
          <ListBlock
            title="Новые заявки"
            items={leads}
            empty="Новых заявок нет"
            selectedId={selectedId}
            onSelect={pickDeal}
            onMore={() => onFlash(['new'])}
          />
        </div>

        <div className="dash-meetings">
          <ListBlock
            title="Визиты клиентов"
            items={meetings}
            empty="Ближайших визитов нет"
            selectedId={selectedId}
            onSelect={pickDeal}
            onMore={() => onFlash(['meeting', 'td', 'handover'])}
          />
        </div>
      </div>

      {slot ? (
        <NewDealModal user={user} at={slot} onCreate={book} onClose={() => setSlot(null)} />
      ) : null}
    </div>
  );
}
