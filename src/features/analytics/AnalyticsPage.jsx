import { useMemo, useState } from 'react';
import { DualChart, Funnel, RankBars, Sparkline, StageBar } from '../dashboard/charts.jsx';
import { seriesBuckets, ratingByDay } from '../dashboard/metrics.js';
import PeriodPicker from '../../components/PeriodPicker.jsx';
import { defaultRange, sameRange } from '../../lib/period.js';
import { formatPriceShort } from '../deals/dealView.js';
import { withCount, LEADS, LEADS_OF, SALES } from '../../lib/plural.js';
import Stars from '../../components/Stars.jsx';
import { ratingOf, formatScore, SCORES } from '../deals/rating.js';
import {
  funnel, dynamics, byModel, sourceConversion, pipeline,
  summaryOf, createdIn, closedIn, tileStats,
} from './analytics.js';

/* Аналитика.

   Раздел отвечает на четыре вопроса подряд: сколько пришедших клиентов
   купили, как они шли по воронке, что происходит с деньгами прямо
   сейчас и что именно покупают. Поэтому блоки стоят в этом порядке,
   а не по размеру.

   Личное и общее разведено намеренно. Воронка, динамика, конверсия,
   продажи и деньги в работе — работа самого менеджера: чужие сделки
   в них ничего не объясняют. Источники лидов и топ моделей — про рынок
   и спрос, и по пяти собственным продажам их строить бессмысленно.
   У руководителя и администратора оба набора совпадают: они и так видят
   весь салон.

   Вся страница — одна сетка без прокрутки. Блоки не переносятся вниз,
   а делят экран: аналитику смотрят целиком, сравнивая блоки друг
   с другом, и прокрутка это сравнение ломает.

   Верхний ряд вынесен из сетки в отдельную полосу. Плиток пять, а
   колонок в сетке четыре, и подгонять одно под другое значило бы либо
   мельчить нижние блоки, либо оставлять в ряду дырку. */

export default function AnalyticsPage({ user, deals, allDeals, selection, onSelect }) {
  const [range, setRange] = useState(() => defaultRange());
  const [hoverSource, setHoverSource] = useState(null);
  const [hoverModel, setHoverModel] = useState(null);
  const [hoverStage, setHoverStage] = useState(null);

  const salon = allDeals ?? deals;
  const atDefault = sameRange(range, defaultRange());

  const own = useMemo(() => summaryOf(deals, range), [deals, range]);

  const steps = useMemo(() => funnel(createdIn(deals, range)), [deals, range]);

  const series = useMemo(() => {
    const { step, list } = seriesBuckets(range);
    return { step, points: dynamics(deals, range, step, list) };
  }, [deals, range]);

  /* Плитки берут те же корзины, что и график динамики: форма ряда
     в плитке и линия под ней должны рассказывать одно и то же */
  const stats = useMemo(
    () => tileStats(deals, range, seriesBuckets(range).list),
    [deals, range]
  );

  const sources = useMemo(() => sourceConversion(salon, range), [salon, range]);

  const models = useMemo(
    () => byModel(closedIn(salon, range).filter((d) => d.stage === 'sold')),
    [salon, range]
  );

  /* Деньги в работе периоду не подчиняются: это положение дел на
     сейчас, а не итог отрезка. По той же причине блок считается от
     своих сделок — у менеджера его собственная воронка, у руководителя
     весь зал. */
  const pipe = useMemo(() => pipeline(deals), [deals]);

  /* Рейтинг тоже не подчиняется выбранному периоду. Это не показатель
     отрезка, а репутация: клиент оценивает менеджера один раз за
     сделку, выдач за месяц у одного человека две-три, и «4,0 за август»
     против «5,0 за июль» — разница между двумя отзывами и одним, а не
     между хорошей и плохой работой. */
  const rating = useMemo(() => ratingOf(deals), [deals]);

  /* Как балл менялся. Ряд накопительный: средняя по всем оценкам,
     полученным к каждому дню. Считать балл за отдельный день нельзя —
     выдач у менеджера две-три в месяц, и в день с единственным отзывом
     «средняя» равна этому отзыву. Линия отвечает на единственный
     вопрос, который к рейтингу и возникает: держится он, растёт
     или проседает. */
  const ratingTrail = useMemo(() => ratingByDay(deals), [deals]);

  /* Выбор описывается видом и ключом, а не готовым списком: панель
     пересобирает его сама и потому всегда согласована с периодом.

     Снятие выбора повторным кликом здесь не обрабатывается — этим
     занимается оболочка для всех разделов сразу. Дублировать логику
     значило бы отменять её: два переключения подряд возвращают
     исходное состояние, и панель переставала открываться. */
  const pick = (kind, key, title, extra) =>
    onSelect({ type: 'insight', kind, key, title, range, ...extra });

  const activeOf = (kind) =>
    selection?.type === 'insight' && selection.kind === kind ? selection.key : null;

  const conversionKey = activeOf('conversion');

  /* Длина полосы приводится к лучшей строке, а не к сумме всех.

     Конверсия в проценты от целого не складывается вовсе, а выручка
     складывается, но доля здесь не вопрос: читатель сравнивает модели
     между собой, а не считает, какую часть салона занимает каждая. */
  const scale = (value, peak) => (peak > 0 ? (value / peak) * 100 : 0);

  const bestRate = Math.max(...sources.items.map((r) => r.rate), 0);
  const topRevenue = Math.max(...models.map((r) => r.revenue), 0);

  return (
    <div className="page analytics">
      <div className="analytics-grid">
        {/* ─── Полоса показателей ─── */}
        <div className="analytics-tiles">
          {/* Конверсия считается от заявок периода, а не от закрытых
              сделок, — и подпись под числом прямо называет базу.
              Без неё читатель сверяет её с соседней плиткой продаж,
              у которой база другая (закрытые в периоде), и видит
              расхождение там, где его нет. */}
          <Tile
            title="Конверсия"
            value={own.conversion}
            unit="%"
            /* Конверсия всегда акцентная, как и на дашборде: это
               главный показатель раздела, и перекрашивать его
               в зелёный или красный значит спорить с этим
               за внимание */
            tone="accent"
            series={stats.conversion.series}
            trend={stats.conversion.trend}
            note={`${own.wonOfLeads.length} из ${withCount(own.leads.length, LEADS_OF)}`}
            active={conversionKey === 'all'}
            onPick={() => pick('conversion', 'all', 'Конверсия')}
          />

          <Tile
            title="Продано"
            value={own.sold.length}
            series={stats.sold.series}
            tone={stats.sold.trend >= 0 ? 'success' : 'danger'}
            trend={stats.sold.trend}
            note="закрыто за период"
            active={conversionKey === 'sold'}
            onPick={() => pick('conversion', 'sold', 'Успешные сделки')}
          />

          <Tile
            title="Выручка"
            value={formatPriceShort(own.revenue)}
            series={stats.revenue.series}
            tone={stats.revenue.trend >= 0 ? 'success' : 'danger'}
            trend={stats.revenue.trend}
            note="по закрытым сделкам"
            active={conversionKey === 'revenue'}
            onPick={() => pick('conversion', 'revenue', 'Выручка')}
          />

          <Tile
            title="Средний чек"
            value={formatPriceShort(own.average)}
            series={stats.average.series}
            tone="info"
            trend={stats.average.trend}
            /* Подпись показывает саму арифметику: «средний чек» —
               термин, который читают по-разному, а «5,1 млрд ÷ 15
               продаж» объяснений не требует */
            note={
              own.sold.length
                ? `${formatPriceShort(own.revenue)} ÷ ${withCount(own.sold.length, SALES)}`
                : 'продаж за период нет'
            }
            active={conversionKey === 'average'}
            onPick={() => pick('conversion', 'average', 'Средний чек')}
          />

          <RatingTile
            rating={rating}
            series={ratingTrail}
            active={selection?.type === 'rating'}
            onPick={() => onSelect({ type: 'rating', managerId: null })}
          />
        </div>

        {/* ─── Динамика ─── */}
        <div className="card block-dynamics">
          <div className="card-head">
            <span className="card-title">Динамика продаж</span>
            {/* Выбор периода стоит в шапке этой карточки, как на
                дашборде он стоит в шапке «Выручки». Отдельной строкой
                наверху он занимал сорок пикселей высоты, оставляя
                слева пустоту во всю ширину экрана, — а раздел и так
                обязан помещаться без прокрутки.

                Период по-прежнему управляет всеми блоками раздела,
                кроме денег в работе и рейтинга: он самый крупный
                здесь, и глаз всё равно находит его первым. */}
            <PeriodPicker
              range={range}
              onChange={setRange}
              onReset={() => setRange(defaultRange())}
              canReset={!atDefault}
            />
          </div>

          <DualChart
            points={series.points}
            step={series.step}
            periodKey={`${range.from}-${range.to}`}
            onPick={(p) => pick('day', String(p.at), `Продажи · ${p.label}`, { end: p.end })}
          />
        </div>

        {/* ─── Воронка ─── */}
        <div className="card block-funnel">
          <div className="card-head">
            <span className="card-title">Воронка продаж</span>
            <span className="card-note">{withCount(steps[0]?.count ?? 0, LEADS)}</span>
          </div>
          <Funnel
            rows={steps}
            activeKey={activeOf('stage')}
            onPick={(r) => pick('stage', r.id, `Воронка · ${r.name}`)}
          />
        </div>

        {/* ─── Источники: не объём, а толк ───

            Кольцо с долями отвечало на «откуда заявок больше», но
            решения из этого не следует: бюджет двигают туда, откуда
            приходят покупатели, а не звонки. Полоса показывает
            конверсию источника, числа рядом — из скольких заявок она
            получена, а порядок остаётся по объёму: крупные источники
            сверху, чтобы редкий случай «одна заявка, одна продажа»
            не возглавлял список со своими ста процентами. */}
        <div className="card block-sources">
          <div className="card-head">
            <span className="card-title">Источники лидов</span>
            {/* Менеджеру помечено, что блок про весь зал: его
                собственная конверсия стоит плиткой наверху и считается
                от четырнадцати заявок, а здесь их семьдесят четыре.
                Без пометки два разных числа выглядят как расхождение.
                Руководителю помечать нечего — он и так видит салон. */}
            <span className="card-note">
              {user.role === 'manager' ? 'салон · ' : ''}
              {sources.sold} из {withCount(sources.total, LEADS_OF)}
            </span>
          </div>

          {sources.total === 0 ? (
            <p className="widget-empty">Заявок за период нет</p>
          ) : (
            <RankBars
              items={sources.items.map((r) => ({
                key: r.key,
                name: r.name,
                fill: scale(r.rate, bestRate),
                value: r.leads ? `${Math.round(r.rate)}%` : '—',
                note: r.leads ? `${r.sold} из ${r.leads}` : 'нет заявок',
              }))}
              activeKey={activeOf('source')}
              onHover={setHoverSource}
              onPick={(key) => pick('source', key, `Источник · ${key}`)}
            />
          )}
        </div>

        {/* ─── Деньги в работе ───

            Единственный блок раздела, который смотрит вперёд, а не
            назад: остальные подводят итог периода, этот показывает,
            что в воронке прямо сейчас и на какую сумму. Для
            руководителя это первый вопрос к салону, и до сих пор
            ответа на него не было нигде — ни здесь, ни на дашборде.

            Лента под суммой отвечает на «где лежит основная масса»:
            четыре числа в строках ниже приходится складывать в уме,
            а перекос воронки виден с одного взгляда. Цвета — те же,
            что красят колонки канбана, чтобы «В процессе» не
            приходилось опознавать по двум разным кодам. */}
        <div className="card block-pipeline">
          <div className="card-head">
            <span className="card-title">Деньги в работе</span>
            <span className="card-note">сейчас</span>
          </div>

          {pipe.count === 0 ? (
            <p className="widget-empty">Активных сделок нет</p>
          ) : (
            <div className="pipe">
              {/* Строки с разбором суммы на твёрдую и оценочную здесь
                  больше нет. Она объясняла то, что и так сказано
                  в строках: у шагов, где цена взята из каталога, сумма
                  подписана «от». Два объяснения одного и того же
                  съедали место, которое нужнее ленте и самим строкам. */}
              <span className="pipe-sum tnum">{formatPriceShort(pipe.total)}</span>

              <StageBar
                rows={pipe.rows}
                activeKey={hoverStage ?? activeOf('pipeline')}
                onHover={setHoverStage}
                onPick={(key) => {
                  const row = pipe.rows.find((r) => r.key === key);
                  if (row) pick('pipeline', key, `В работе · ${row.name}`);
                }}
              />

              <div className="pipe-rows" onMouseLeave={() => setHoverStage(null)}>
                {pipe.rows.map((r, i) => (
                  <button
                    key={r.key}
                    className={[
                      'pipe-row',
                      activeOf('pipeline') === r.key ? 'active' : '',
                      hoverStage === r.key ? 'hot' : '',
                    ].filter(Boolean).join(' ')}
                    onMouseEnter={() => setHoverStage(r.key)}
                    onClick={() => pick('pipeline', r.key, `В работе · ${r.name}`)}
                  >
                    {/* Точка цвета этапа — тот же код, что в канбане
                        и в ленте над списком */}
                    {/* Точка той же ступени, что и сегмент ленты над
                        списком: строка и её доля опознаются по одному
                        оттенку */}
                    <span
                      className={`pipe-dot tone-${Math.max(1, Math.min(5, pipe.rows.length - i))}`}
                      aria-hidden="true"
                    />
                    <span className="pipe-stage">{r.name}</span>
                    <span className="pipe-count tnum">{r.count}</span>
                    {/* «от», а не «≈». Значок приближения мелкий,
                        малозаметный и говорит неправду: цена взята
                        из каталога по начальной комплектации, то есть
                        это не «примерно столько», а «не меньше
                        столького». Салон и в прайсе пишет «от». */}
                    <span className={`pipe-money tnum${r.estimated ? ' guess' : ''}`}>
                      {r.estimated ? <span className="pipe-from">от </span> : null}
                      {formatPriceShort(r.total)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ─── Топ моделей ───

            Кольцо здесь было бесполезно ровно потому, что считало
            штуки: при десяти продажах на пять моделей выходило пять
            равных секторов по двадцать процентов — орнамент, а не
            диаграмма. Деньги различают модели сразу, поэтому полоса
            меряет выручку, а штуки стоят рядом пояснением. */}
        <div className="card block-models">
          <div className="card-head">
            <span className="card-title">Топ моделей</span>
            {/* В углу — сколько машин, а не сумма: суммы стоят
                в самих строках, и повторять их итогом значит
                показывать одно и то же дважды */}
            <span className="card-note">
              {models.reduce((sum, r) => sum + r.count, 0)} продано
            </span>
          </div>

          {models.length === 0 ? (
            <p className="widget-empty">Продаж за период нет</p>
          ) : (
            <RankBars
              items={models.map((r) => ({
                key: r.key,
                name: r.name,
                fill: scale(r.revenue, topRevenue),
                value: formatPriceShort(r.revenue),
                note: `${r.count} шт`,
              }))}
              activeKey={activeOf('model')}
              onHover={setHoverModel}
              onPick={(key) => pick('model', key, `Модель · ${key}`)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/* Плитка показателя.

   Четыре одинаковых по устройству плитки — повод для общего
   компонента, а не для четырёх копий разметки: расходиться они
   начали бы с первой же правки.

   Значение приходит готовым: у конверсии это число с единицей,
   у денег — уже отформатированная строка вроде «1,5 млрд». Форматировать
   внутри плитки значило бы учить её отличать проценты от сумм. */
function Tile({ title, value, unit, series, tone, trend, note, active, onPick }) {
  return (
    <button className={`card tile${active ? ' active' : ''}`} onClick={onPick}>
      <span className="card-title">{title}</span>
      <span className="tile-value tnum">
        {value}{unit ? <span className="tile-unit">{unit}</span> : null}
      </span>
      <Sparkline series={series} tone={tone} height={26} />
      <TileFoot trend={trend} note={note} />
    </button>
  );
}

/* Рейтинг — пятая плитка ряда.

   Раньше карточка занимала четверть верхнего ряда и показывала общий
   балл вместе с тремя критериями построчно. Места это стоило много,
   а различить «4,3 / 4,3 / 4,1» на глаз всё равно невозможно: три
   почти одинаковых числа не говорят, что исправлять. Разбор по
   критериям целиком переехал в правую панель, где он и так был, —
   вместе с отзывами, ради которых туда и заходят.

   В плитке осталось то, ради чего на рейтинг смотрят мельком: общий
   балл, звёзды и число оценок. Рейтинг из четырёх отзывов и из сорока
   — разные по надёжности числа, и это важнее оговорки про период. */
function RatingTile({ rating, series, active, onPick }) {
  /* Изменение в баллах, а не в процентах. «Рейтинг вырос на 7%»
     требует пересчёта обратно в балл, чтобы понять, много это или
     мало, — а «+0,3» и есть ответ, в тех же единицах, что само число.
     Проценты здесь вдобавок врут масштабом: шкала начинается не
     с нуля, и подъём с 4,2 до 4,5 — это семь процентов от числа,
     но почти треть того запаса, что оставался до пятёрки. */
  const move = series.length > 1
    ? Number((series[series.length - 1] - series[0]).toFixed(1))
    : 0;

  /* Ряд из одной точки линией не нарисовать. Ровная черта на уровне
     текущего балла честнее пустого места: она говорит «менялось
     не на чем», а не «данных нет». */
  const trail = series.length > 1 ? series : [rating.overall, rating.overall];

  return (
    <button
      className={`card tile tile-rating${active ? ' active' : ''}`}
      onClick={onPick}
      aria-label="Рейтинг — открыть отзывы клиентов"
    >
      <span className="card-title">Рейтинг</span>

      {rating.count === 0 ? (
        <>
          <span className="tile-value tnum">—</span>
          <span className="tile-foot">
            <span className="tile-note">оценок пока нет</span>
          </span>
        </>
      ) : (
        <>
          {/* Звёзды справа от числа, в одной с ним строке. Балл читают
              первым — он точнее, — а звёзды переводят его в меру,
              которую видно, не читая: четыре с половиной это «хорошо»
              без всякого пересчёта. */}
          <span className="tile-score">
            <span className="tile-value tnum">
              {formatScore(rating.overall)}
              <span className="tile-unit">/ 5</span>
            </span>
            <Stars value={rating.overall} size="md" />
          </span>

          <Sparkline series={trail} tone="accent" height={26} />

          <TileFoot
            trend={move}
            trendLabel={`${move > 0 ? '+' : '−'}${formatScore(Math.abs(move))}`}
            note={withCount(rating.count, SCORES)}
          />
        </>
      )}
    </button>
  );
}

/* Подвал плитки: изменение к прошлому периоду и пояснение.

   Изменение стоит перед пояснением и покрашено по направлению —
   так же, как на дашборде. Ноль не показывается вовсе: «0%» выглядит
   как значение, хотя означает «ничего не изменилось», и в ряду
   с настоящими приростами читается как провал. */
function TileFoot({ trend, trendLabel, note }) {
  const up = trend > 0;

  return (
    <span className="tile-foot">
      {trend !== 0 ? (
        /* Подпись можно задать свою: у рейтинга изменение считается
           в баллах, и «+7%» там означало бы не то, что написано */
        <span className={`metric-trend ${up ? 'up' : 'down'}`}>
          {trendLabel ?? `${up ? '+' : '−'}${Math.abs(trend)}%`}
        </span>
      ) : null}
      <span className="tile-note">{note}</span>
    </span>
  );
}
