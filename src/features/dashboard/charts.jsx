import { useMemo, useState } from 'react';
import { roundShares } from '../../lib/percent.js';
import useMeasure from '../../lib/useMeasure.js';

/* Графики на чистом SVG, без библиотек.

   Координаты считаются в реальных пикселях, а не в условном viewBox,
   растянутом по ширине: иначе вместе с графиком масштабируются подписи
   и на широком блоке текст расползается.

   Линии сглажены кубическими кривыми. Ломаная из отрезков читается как
   набор треугольников, а не как динамика показателя. */

/* Кривая через все точки — монотонная интерполяция (Фрич — Карлсон).

   Раньше направление в точке задавалось просто разностью соседей.
   На резком пике это даёт выброс: перед подъёмом кривая сначала ныряет
   вниз, а после спуска проваливается ниже нуля — выглядит так, будто
   выручка уходила в минус, хотя в данных этого нет.

   Здесь наклон в каждой точке ограничивается наклоном соседних отрезков,
   поэтому кривая не выходит за коридор между значениями: между двумя
   точками она только растёт или только падает, а в локальных максимумах
   и минимумах наклон обнуляется — вершина получается скруглённой, но
   лишнего движения перед ней нет. */
function smoothPath(points) {
  const n = points.length;
  if (n < 2) return '';

  /* Наклоны отрезков. Нулевая ширина невозможна — точки идут по сетке
     с постоянным шагом, но защита от деления на ноль дешевле разбора
     NaN в готовом пути */
  const slope = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    slope.push(dx === 0 ? 0 : (points[i + 1].y - points[i].y) / dx);
  }

  /* Предварительный наклон в точке — среднее соседних отрезков.
     Если отрезки разнонаправлены, точка является вершиной, и наклон
     обнуляется: именно это убирает «клюв» перед пиком */
  const m = new Array(n);
  m[0] = slope[0];
  m[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    m[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  }

  /* Ограничение Фрича — Карлсона: наклоны на концах отрезка ужимаются
     так, чтобы кубика внутри него оставалась монотонной */
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }

    const a = m[i] / slope[i];
    const b = m[i + 1] / slope[i];
    const s = a * a + b * b;

    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * slope[i];
      m[i + 1] = t * b * slope[i];
    }
  }

  const d = [`M${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`];

  for (let i = 0; i < n - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    const dx = (p2.x - p1.x) / 3;

    const c1y = p1.y + m[i] * dx;
    const c2y = p2.y - m[i + 1] * dx;

    d.push(
      `C${(p1.x + dx).toFixed(1)} ${c1y.toFixed(1)}, ${(p2.x - dx).toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
    );
  }

  return d.join(' ');
}

/* ─────────────────── СПАРКЛАЙН ───────────────────
   Как в Operate: одна тонкая линия без заливки и осей. Показывает
   форму, а не значения — цифра стоит рядом. */

export function Sparkline({ series, tone = 'accent', height = 38 }) {
  const [ref, { width }] = useMeasure();
  /* Высота задаётся аргументом, а не только стилем: сама линия рисуется
     в системе координат svg, и ужать контейнер стилями недостаточно —
     svg остаётся прежней высоты и вылезает за карточку. */
  const H = height;
  /* Поле сверху и снизу: без него сглаженная кривая на пиках выходила
     за границы блока и подрезалась строкой с процентом */
  const PAD = 7;

  const { path, flat } = useMemo(() => {
    if (!width || series.length < 2) return { path: '', flat: false };

    const min = Math.min(...series);
    const max = Math.max(...series);
    const isFlat = max === min;

    /* Ряд без изменений рисуем ровно по середине и приглушаем. Иначе
       прямая липнет к нижнему краю и выглядит как оборвавшийся график,
       хотя означает всего лишь «показатель не менялся». */
    const span = max - min || 1;
    const points = series.map((v, i) => ({
      x: (i / (series.length - 1)) * width,
      y: isFlat ? H / 2 : H - PAD - ((v - min) / span) * (H - PAD * 2),
    }));

    return { path: smoothPath(points), flat: isFlat };
  }, [series, width]);

  return (
    <div className={`spark tone-${tone}${flat ? ' flat' : ''}`} ref={ref} style={{ height: H }}>
      {path ? (
        <svg width={width} height={H} aria-hidden="true">
          <path className="spark-line" d={path} />
        </svg>
      ) : null}
    </div>
  );
}

/* ─────────────────── ГРАФИК ВЫРУЧКИ ─────────────────── */

const formatBillions = (v) => {
  if (v >= 1e9) return `${(v / 1e9).toFixed(1).replace('.', ',')} млрд`;
  if (v >= 1e6) return `${Math.round(v / 1e6)} млн`;
  return v ? `${Math.round(v / 1e3)} тыс` : '0';
};

/* Круглый шаг шкалы. Деление максимума на четыре даёт подписи вроде
   «847 млн» — их невозможно сравнить на глаз. Шаг подбирается из ряда
   1–2–2,5–5–10, поэтому на оси стоят читаемые числа, а верхняя линия
   сетки совпадает с краем поля. */
function niceScale(max, ticks = 4) {
  const raw = max / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / pow;
  const stepped = (norm > 5 ? 10 : norm > 2.5 ? 5 : norm > 2 ? 2.5 : norm > 1 ? 2 : 1) * pow;

  const top = stepped * ticks;
  return { top, values: Array.from({ length: ticks + 1 }, (_, i) => stepped * i) };
}

const STEP_NOTE = { week: ' · неделя', month: ' · месяц' };

export function AreaChart({ points, step, periodKey, future }) {
  const [ref, { width, height }] = useMeasure();
  const [hover, setHover] = useState(null);

  /* Подписи вынесены за поле графика, как на образце: слева колонка под
     значения, снизу полоса под даты. Границ у поля нет — его очерчивают
     сама сетка и крайние подписи. */
  /* Левое поле считается по самой широкой подписи оси, а не на глаз.
     При 46 подпись «1,0 млрд» шириной 40 пикселей ставилась концом
     на отметку 36 и уезжала за левый край на четыре пикселя — на
     графике оставалось «,0 млрд». */
  const PAD = { top: 10, right: 10, bottom: 26, left: 56 };

  const geom = useMemo(() => {
    if (!width || !height || points.length === 0) return null;

    const innerW = width - PAD.left - PAD.right;
    const innerH = height - PAD.top - PAD.bottom;
    if (innerW <= 0 || innerH <= 0) return null;

    /* Шкала строится по состоявшимся дням. Будущие корзины пустые, и
       включать их в максимум нечем — а вот ось из-за них не сжимается:
       период показывается целиком в любом случае */
    const done = points.filter((p) => p.value !== null);
    const peak = Math.max(...done.map((p) => p.value), 1);
    const scale = niceScale(peak);
    const base = PAD.top + innerH;

    /* Без продаж шкала вырождается: все четыре деления округляются в ноль,
       и ось превращается в столбик из «0 тыс». Линии сетки в этом случае
       остаются — они держат поле, — а подписи убираются */
    const scaled = done.some((p) => p.value > 0);

    const xy = points.map((p, i) => ({
      ...p,
      /* Точка стоит в середине своей корзины, а не по краям поля.

         Корзина — это день, неделя или месяц целиком, у неё есть
         ширина, и значение относится ко всему отрезку. При раскладке
         по краям первая и последняя точки прилипали к границам поля,
         и у короткого периода — три дня, скажем — крайние дни
         выглядели обрезанными: линия начиналась прямо от рамки.
         Теперь по бокам остаются ровные участки в половину корзины,
         и видно, что у крайних дней есть своя ширина. */
      x: PAD.left + ((i + 0.5) / points.length) * innerW,
      y: p.value === null ? null : base - (p.value / scale.top) * innerH,
    }));

    /* Линия рисуется только по наступившим дням и обрывается на
       сегодняшнем. Продлевать её до конца месяца нулями значило бы
       показать провал там, где просто ещё нет данных. */
    const drawn = xy.filter((p) => p.y !== null);
    const first = drawn[0];
    const last = drawn[drawn.length - 1];
    const edgeRight = PAD.left + innerW;

    /* Линия доводится до краёв поля прямыми участками.

       Точка на графике — это не мгновение, а корзина: день, неделя
       или месяц целиком. У корзины есть ширина, и значение держится
       на всём её протяжении. Без этих участков выбранный один день
       превращался в одинокую точку посреди пустого поля — читатель
       видел маркер и не понимал, что это уровень, а не выброс.

       Вправо линия доводится только у завершённого периода. Если
       последняя корзина ещё не наступила, ровный участок до правого
       края означал бы, что данные там есть и они такие же, — а их
       просто нет. */
    const finished = drawn.length > 0 && last === xy[xy.length - 1];

    /* Контур строится одним куском: начинается у левого края, идёт
       через точки и заканчивается у правого. Разбивать его на три
       отрезка с отдельными M нельзя — заливка замыкается по каждому
       подпути отдельно, и под графиком появляется косой клин. */
    const core = drawn.length > 1 ? smoothPath(drawn).replace(/^M/, 'L') : '';
    const areaRight = finished ? edgeRight : (last?.x ?? PAD.left);

    const line = first
      ? [
          `M${PAD.left} ${first.y.toFixed(1)}`,
          `L${first.x.toFixed(1)} ${first.y.toFixed(1)}`,
          core,
          finished ? `L${edgeRight} ${last.y.toFixed(1)}` : '',
        ].filter(Boolean).join(' ')
      : '';

    const area = line
      ? `${line} L${areaRight.toFixed(1)} ${base} L${PAD.left} ${base} Z`
      : '';

    /* Маркеры ставятся, когда точек мало: на месяце их тридцать одна
       и они сливаются в пунктир, а на трёх днях без них непонятно,
       где кончается одна корзина и начинается другая. */
    const dots = drawn.length <= 10 ? drawn : [];

    /* Нулевую линию не подписываем и не рисуем: её роль играет нижняя
       граница поля, а «0» на оси только добавляет шума */
    const grid = scale.values.slice(1).map((v) => ({
      y: base - (v / scale.top) * innerH,
      label: scaled ? formatBillions(v) : '',
    }));

    /* Вертикальные засечки стоят там же, где подписи дат: сетка получается
       связной, а не двумя независимыми наборами линий.

       Шаг считается от ширины, а не задан числом: на девятистах пикселях
       помещается четырнадцать подписей, на трёхстах — пять. Ширина одной
       подписи взята с запасом, чтобы соседние не соприкасались даже на
       самых длинных («сен 26»). Первая точка всегда подписана — иначе
       начало периода приходится угадывать. */
    const fit = Math.max(2, Math.floor(innerW / 72));
    const every = Math.max(1, Math.ceil(xy.length / fit));

    /* Крайние подписи прижимаются к краю поля, а не центрируются по своей
       засечке: у последней точки половина текста уходила за границу
       карточки и обрезалась. Сдвиг заметен только на самих краях, где
       ошибиться в дате всё равно невозможно. */
    const EDGE = 22;
    const right = PAD.left + innerW;
    const marks = xy
      .filter((_, i) => i % every === 0)
      .map((p) => ({
        ...p,
        anchor: p.x - PAD.left < EDGE ? 'start' : right - p.x < EDGE ? 'end' : 'middle',
      }));

    return { xy, drawn, dots, line, area, grid, marks, innerH, innerW, base };
  }, [points, width, height]);

  /* Положение курсора в процентах от поля — к нему привязана
     подсказка. Раньше она стояла в фиксированной точке сверху и
     ложилась прямо на линию: чтобы прочитать число, приходилось
     убирать курсор, а тогда подсказка исчезала. */
  const [pointer, setPointer] = useState(null);

  const onMove = (e) => {
    if (!geom || geom.drawn.length === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    setPointer({
      x: (x / box.width) * 100,
      y: ((e.clientY - box.top) / box.height) * 100,
    });
    let nearest = geom.drawn[0];
    for (const p of geom.drawn) {
      if (Math.abs(p.x - x) < Math.abs(nearest.x - x)) nearest = p;
    }
    setHover(nearest);
  };

  return (
    <div
      className="chart-wrap"
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={() => {
        setHover(null);
        setPointer(null);
      }}
    >
      {points.length === 0 ? <p className="chart-empty">Период пустой</p> : null}

      {/* Будущий период: ось на месте, данных нет и быть не может */}
      {future ? <p className="chart-empty over">Период ещё не наступил</p> : null}

      {geom ? (
        <svg className="chart" width={width} height={height}>
          {/* Заливка растворяется книзу: у нуля она почти прозрачна,
              к вершинам заметнее — но всё равно слабее самой линии,
              иначе площадь начинает спорить с графиком */}
          <defs>
            <linearGradient id="revenue-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.26" />
              <stop offset="55%" stopColor="var(--accent)" stopOpacity="0.09" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Сетка пунктиром по обеим осям: сплошные линии спорят
              с самой кривой */}
          {geom.grid.map((g) => (
            <line
              key={`h-${g.y}`}
              className="chart-grid"
              x1={PAD.left}
              y1={g.y}
              x2={PAD.left + geom.innerW}
              y2={g.y}
            />
          ))}

          {geom.marks.map((p) => (
            <line
              key={`v-${p.at}`}
              className="chart-grid"
              x1={p.x}
              y1={PAD.top}
              x2={p.x}
              y2={geom.base}
            />
          ))}

          {/* key на период перезапускает анимацию проявления: данные
              стали другими, поэтому график появляется заново.
              При изменении одной лишь ширины key не меняется, и линия
              с заливкой плавно перетекают по transition */}
          {geom.line ? (
            <>
              <path key={`area-${periodKey}`} className="chart-area reload" d={geom.area} />
              <path key={`line-${periodKey}`} className="chart-line reload" d={geom.line} />
            </>
          ) : null}

          {/* Подписи снаружи поля */}
          {geom.grid.map((g) => (
            <text key={`y-${g.y}`} className="chart-axis" x={PAD.left - 10} y={g.y + 3} textAnchor="end">
              {g.label}
            </text>
          ))}

          {geom.marks.map((p) => (
            <text
              key={`x-${p.at}`}
              className="chart-axis"
              x={p.anchor === 'start' ? PAD.left : p.anchor === 'end' ? PAD.left + geom.innerW : p.x}
              y={height - 8}
              textAnchor={p.anchor}
            >
              {p.label}
            </text>
          ))}

          {hover ? (
            <g>
              <line className="chart-cursor" x1={hover.x} y1={PAD.top} x2={hover.x} y2={geom.base} />
              <circle className="chart-dot" cx={hover.x} cy={hover.y} r="4" />
            </g>
          ) : null}

          {/* Кольцо цвета поверхности вокруг маркера: там, где точки
              стоят близко, без него они слипаются в одно пятно */}
          {geom.dots.map((d) => (
            <circle key={`d-${d.at}`} className="chart-node" cx={d.x} cy={d.y} r="4" />
          ))}
        </svg>
      ) : null}

      {/* Подсказка обычным элементом, а не текстом внутри SVG: так она
          получает фон, скругление и плавное появление.

          Идёт за курсором и отходит от него в сторону, а у правого
          края поля перекидывается влево, у верхнего — вниз. Стоя на
          самой линии, она закрывала именно тот участок, ради которого
          её и открыли. */}
      {hover && geom ? (
        <div
          className="chart-tip"
          style={(() => {
            const at = pointer ?? { x: (hover.x / Math.max(width, 1)) * 100, y: 20 };
            const left = at.x > 60;
            const below = at.y < 34;
            return {
              left: `${at.x}%`,
              top: `${at.y}%`,
              transform: `translate(${left ? 'calc(-100% - 16px)' : '16px'}, ${below ? '16px' : 'calc(-100% - 16px)'})`,
            };
          })()}
        >
          <span className="chart-tip-value tnum">{formatBillions(hover.value)}</span>
          <span className="chart-tip-date">
            {hover.label}{STEP_NOTE[step] ?? ''}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/* ─────────────────── КОЛЬЦЕВАЯ ДИАГРАММА ───────────────────

   Кольцо годится ровно для одной задачи: показать соотношение долей
   с одного взгляда, когда секторов не больше шести. Сравнивать близкие
   значения по нему нельзя — глаз плохо оценивает углы, — поэтому рядом
   всегда стоит легенда с числами, и она, а не кольцо, отвечает на
   вопрос «на сколько больше».

   Цвет — ступени одного тона, а не набор самостоятельных цветов.
   Кольцо всегда отсортировано по величине, поэтому цвет означает
   место: первая доля самая заметная, дальше по убыванию. Опознание
   берёт на себя легенда — название каждой доли стоит рядом с числом.

   Раньше здесь была вторая, категориальная палитра. Её убрали, когда
   выяснилось, что оба кольца в проекте показывают рейтинг: держать
   ради этого второй набор цветов и второй режим значило бы оставить
   в коде развилку, по которой никто не ходит. */

const polar = (cx, cy, r, angle) => {
  const a = ((angle - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};

function ringPath(cx, cy, rOuter, rInner, from, to) {
  const [x1, y1] = polar(cx, cy, rOuter, from);
  const [x2, y2] = polar(cx, cy, rOuter, to);
  const [x3, y3] = polar(cx, cy, rInner, to);
  const [x4, y4] = polar(cx, cy, rInner, from);
  const large = to - from > 180 ? 1 : 0;

  return [
    `M${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `A${rOuter} ${rOuter} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `L${x3.toFixed(2)} ${y3.toFixed(2)}`,
    `A${rInner} ${rInner} 0 ${large} 0 ${x4.toFixed(2)} ${y4.toFixed(2)}`,
    'Z',
  ].join(' ');
}

const SIZE = 168;
const R_OUT = 74;
const R_IN = 52;
const R_MID = (R_OUT + R_IN) / 2;

/* Разделяет секторы не обводка, а просвет фона шириной в два пикселя.

   Обводка добавила бы к диаграмме чернил, которые не несут данных, и
   на тонких секторах съела бы саму долю. Просвет задан в пикселях и
   переводится в градусы по средней линии кольца — иначе на кольце
   другого радиуса тот же угол дал бы визуально другую щель. */
const GAP_PX = 2;
const GAP_DEG = (GAP_PX / (2 * Math.PI * R_MID)) * 360;

export function Donut({
  items,
  total,
  activeIndex,
  onHover,
  onPick,
  caption = 'продано',
  label = 'Доли',
}) {
  const c = SIZE / 2;

  /* Положение курсора в процентах от обёртки.

     Подсказка привязана к нему, а не к середине сектора: стоя на
     самом секторе, она оказывалась ровно под пальцем — курсор её
     и закрывал. Теперь она отходит в сторону от указателя и едет
     за ним, оставаясь видимой. */
  const [pointer, setPointer] = useState(null);

  const track = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    setPointer({
      x: ((e.clientX - box.left) / box.width) * 100,
      y: ((e.clientY - box.top) / box.height) * 100,
    });
  };

  const segments = useMemo(() => {
    let angle = 0;
    const gap = items.length > 1 ? GAP_DEG : 0;

    return items.map((item, i) => {
      const sweep = (item.share / 100) * 360;
      const from = angle + gap / 2;
      /* Доля меньше самого просвета всё равно должна быть видна: без
         нижней границы сектор схлопнулся бы в ничто и категория
         пропала бы с диаграммы, оставшись в легенде */
      const to = Math.max(from + 0.6, angle + sweep - gap / 2);
      const mid = angle + sweep / 2;
      angle += sweep;

      /* Подсказка встаёт снаружи кольца, а не поверх него: накрывая
         сектор, она прятала ровно то, на что человек смотрит.
         Границы держат её внутри карточки: подсказка сдвинута на
         половину своей высоты, и у сектора на самом верху верхняя
         её часть уезжала поверх заголовка блока. */
      const [tx, ty] = polar(c, c, R_OUT + 12, mid);
      const clamp = (v) => Math.min(80, Math.max(20, (v / SIZE) * 100));

      return {
        ...item,
        index: i,
        /* Явно заданный тон сильнее места: так остаток «Прочие»
           получает нейтральный серый — он не участник рейтинга,
           а всё остальное разом. */
        tone: item.tone ?? Math.min(i + 1, 5),
        path: ringPath(c, c, R_OUT, R_IN, from, to),
        /* Отдельная невидимая дорожка шире самого сегмента: по кольцу
           толщиной в двадцать пикселей курсор соскакивает от малейшего
           движения, и подсказка мигает */
        hit: ringPath(c, c, R_OUT + 10, R_IN - 14, from - gap / 2, to + gap / 2),
        tip: { x: clamp(tx), y: clamp(ty) },
      };
    });
  }, [items, c]);

  if (items.length === 0) {
    return <p className="chart-empty">Продаж пока нет</p>;
  }

  const active =
    activeIndex === null || activeIndex === undefined ? null : segments[activeIndex] ?? null;

  return (
    /* Обёртка нужна подсказке: она обычный элемент, а не текст внутри
       SVG, и позиционируется от края диаграммы */
    <div className="donut-wrap">
      <svg
        className={`donut${active ? ' has-active' : ''}`}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label={label}
        /* Сброс вешаем на всю диаграмму, а не на каждый сегмент: между
           секторами есть просветы, и уход курсора в щель между ними
           сбрасывал бы подсказку при каждом движении */
        onMouseMove={track}
        onMouseLeave={() => {
          setPointer(null);
          onHover?.(null);
        }}
      >
        {segments.map((s) => (
          <path
            key={s.key ?? s.model}
            className={`donut-seg tone-${s.tone}${activeIndex === s.index ? ' active' : ''}`}
            d={s.path}
          />
        ))}

        {segments.map((s) => (
          <path
            key={`hit-${s.key ?? s.model}`}
            className="donut-hit"
            d={s.hit}
            tabIndex={onPick && s.pickable !== false ? 0 : undefined}
            role={onPick && s.pickable !== false ? 'button' : undefined}
            aria-label={`${s.model}: ${s.count}, ${Math.round(s.share)}%`}
            onMouseEnter={() => onHover?.(s.index)}
            /* Клавиатура получает те же сведения, что и мышь: подсказка
               открывается по фокусу, а не только по наведению */
            onFocus={() => onHover?.(s.index)}
            onBlur={() => onHover?.(null)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              if (s.pickable === false) return;
              e.preventDefault();
              onPick?.(s.model);
            }}
            /* Клик по сектору выбирает категорию и не должен закрывать
               панель, поэтому не даём событию дойти до карточки */
            onClick={(e) => {
              e.stopPropagation();
              if (s.pickable === false) return;
              onPick?.(s.model);
            }}
          />
        ))}

        {/* Центр держит итог и не меняется при наведении.

            Раньше здесь показывалась то общая сумма, то число
            наведённого сектора. Цифра прыгала от каждого движения
            курсора, и запомнить итог было невозможно — а именно он
            отвечает на первый вопрос к диаграмме. Подробности сектора
            ушли в подсказку. */}
        <text className="donut-value" x={c} y={c - 1} textAnchor="middle">
          {total}
        </text>
        <text className="donut-label" x={c} y={c + 15} textAnchor="middle">
          {caption}
        </text>
      </svg>

      {/* Значение впереди названия: категорию читатель уже выбрал
          курсором, ему нужно число */}
      {active ? (
        <div
          className="chart-tip donut-tip"
          /* Сторона выбирается от положения указателя: у правого края
             подсказка уходит влево, у верхнего — вниз. Иначе она
             вылезала бы за карточку ровно там, где до края ближе
             всего. Клавиатуре курсора неоткуда взяться, поэтому для
             неё остаётся привязка к сектору. */
          style={(() => {
            const at = pointer ?? active.tip;
            const left = at.x > 52;
            const below = at.y < 42;
            const dx = left ? 'calc(-100% - 14px)' : '14px';
            const dy = below ? '14px' : 'calc(-100% - 14px)';
            return {
              left: `${at.x}%`,
              top: `${at.y}%`,
              transform: `translate(${dx}, ${dy})`,
            };
          })()}
        >
          <span className="chart-tip-value tnum">
            {active.count}
            <span className="donut-tip-share tnum"> · {Math.round(active.share)}%</span>
          </span>
          <span className="chart-tip-date">
            <i className={`donut-tip-key tone-${active.tone}`} aria-hidden="true" />
            {active.model}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/* ─────────────────── ИНДИКАТОР ДОЛИ ───────────────────

   Одно отношение к целому: конверсия, выполнение плана.

   Кольцо здесь было бы кольцом из двух секторов — то есть одним
   числом, нарисованным сложно. Читателю нужна одна величина и
   ощущение «много это или мало»; полоса даёт и то, и другое, занимая
   вчетверо меньше места. */

export function Meter({ value, caption, parts = [], showValue = true }) {
  const pct = Math.max(0, Math.min(100, value));

  return (
    <div className={`meter${showValue ? '' : ' bare'}`}>
      {/* Значение и подпись идут до полосы: в разметке порядок задаёт
          строки сетки, и подпись, стоявшая после полосы, уезжала под
          неё вместо того, чтобы встать рядом с числом.

          Значение можно скрыть: там, где число уже стоит в шапке
          раздела, повторять его — значит показывать одно и то же
          дважды и требовать сверки. */}
      {showValue ? (
        <span className="meter-value">
          {Math.round(pct)}
          <span className="meter-unit">%</span>
        </span>
      ) : null}

      {caption ? <span className="meter-caption">{caption}</span> : null}

      <span className="meter-track">
        <span className="meter-fill" style={{ width: `${pct}%` }} />
      </span>

      {parts.length ? (
        <span className="meter-parts">
          {parts.map((p) => (
            <span key={p.name} className="meter-part">
              {p.name} <b className="tnum">{p.count}</b>
            </span>
          ))}
        </span>
      ) : null}
    </div>
  );
}

/* ─────────────────── ПОЛОСЫ ───────────────────

   Разбивка по категориям горизонтальными полосами.

   Кольцо здесь не годится: причин отказа шесть с лишним, и сектора
   в три градуса невозможно ни разглядеть, ни подписать. Полосы читаются
   при любом числе строк, а названия стоят обычным текстом слева.

   Категории с нулём тоже показываются — приглушёнными. Отсутствие
   причины само по себе новость: «на цену никто не жаловался» — это
   вывод, а пропущенная строка выглядела бы как забытые данные.

   Длина полосы равна той доле, что написана рядом. Раньше она
   считалась от самой частой причины, а подпись — от суммы, и числа
   расходились с картинкой: три причины по одному отказу давали три
   полосы во всю ширину при подписи «33%». Растягивание к максимуму
   задумывалось, чтобы при равномерном распределении разница была
   виднее, — но когда распределение равномерное, разницы и нет,
   и показывать её значит рисовать то, чего в данных не было.

   Цвет несёт смысл, а не тревогу. Раньше все строки были красными:
   в блоке про отказы это не отличало ничего, красным был сам факт
   отказа. Теперь выделена только самая частая причина — ответ на
   вопрос блока. Если причин-лидеров несколько, не выделяется никто:
   подсказывать несуществующего лидера хуже, чем промолчать. */

/* showShare выключает проценты.

   Доля от двух отказов — это «50%», и число это не информирует,
   а вводит в заблуждение: за ним стоит одна сделка. Когда считать
   не из чего, остаются штуки — они честны при любом количестве. */
export function BarList({
  items, total, tone = 'accent', activeKey, onHover, onPick, showShare = true,
}) {
  const percents = roundShares(items.map((i) => (total ? (i.count / total) * 100 : 0)));

  const peak = Math.max(...items.map((i) => i.count), 0);
  const leaders = items.filter((i) => i.count === peak);
  const leadKey = peak > 0 && leaders.length === 1 ? leaders[0].key : null;

  return (
    <div className={`bars tone-${tone}`} onMouseLeave={() => onHover?.(null)}>
      {items.map((item, i) => {
        const Row = onPick ? 'button' : 'div';

        return (
          <Row
            key={item.key}
            type={onPick ? 'button' : undefined}
            className={[
              'bar-row',
              item.count === 0 ? 'empty' : '',
              item.key === leadKey ? 'lead' : '',
              activeKey === item.key ? 'active' : '',
              onPick ? 'pickable' : '',
            ].filter(Boolean).join(' ')}
            onMouseEnter={() => onHover?.(item.key)}
            onClick={onPick ? () => onPick(item.key) : undefined}
          >
            {/* Заливка — фон самой строки, а не полоса под ней.

                Отдельная дорожка занимала вторую строку на каждую
                категорию: список из шести причин вырастал в двенадцать
                строк и переставал помещаться в карточку. Фоном она
                читается так же — длина видна по краю заливки, — но
                стоит там же, где название, и ничего не отрывает
                от подписи. */}
            <span
              className="bar-fill"
              aria-hidden="true"
              style={{ width: item.count > 0 ? `${Math.max(percents[i], 2)}%` : '0%' }}
            />
            {/* Длинные причины не помещаются в узкую карточку и
                усекаются; полное название остаётся в подсказке */}
            <span className="bar-name" title={item.name}>{item.name}</span>
            <span className="bar-count tnum">{item.count}</span>
            {showShare ? <span className="bar-share tnum">{percents[i]}%</span> : null}
          </Row>
        );
      })}
    </div>
  );
}

/* ─────────────────── ПОЛОСЫ ПО ВЕЛИЧИНЕ ───────────────────

   BarList рисует доли от целого: строки складываются в сто процентов,
   и длина полосы означает «какую часть занимает». Здесь другой вопрос —
   не «какая доля», а «насколько больше»: выручка по моделям в сто
   процентов складывается, но интересна не доля, а сама сумма; конверсия
   по источникам не складывается вовсе.

   Поэтому длина приходит готовой (fill), уже приведённой к лучшей
   строке, а не считается от суммы. Разметка та же, что у долей:
   соседние карточки раздела обязаны выглядеть одинаково, иначе читатель
   принимает разное оформление за разный смысл.

   Величина стоит крайней справа и набрана крупно, пояснение к ней —
   рядом и мельче: у моделей это деньги и штуки, у источников —
   конверсия и то, из скольких заявок она получена. */
export function RankBars({ items, tone = 'accent', activeKey, onHover, onPick }) {
  const peak = Math.max(...items.map((i) => i.fill), 0);
  const leaders = items.filter((i) => i.fill === peak);
  const leadKey = peak > 0 && leaders.length === 1 ? leaders[0].key : null;

  return (
    <div className={`bars rank tone-${tone}`} onMouseLeave={() => onHover?.(null)}>
      {items.map((item) => {
        const Row = onPick ? 'button' : 'div';

        return (
          <Row
            key={item.key}
            type={onPick ? 'button' : undefined}
            className={[
              'bar-row',
              item.fill === 0 ? 'empty' : '',
              item.key === leadKey ? 'lead' : '',
              activeKey === item.key ? 'active' : '',
              onPick ? 'pickable' : '',
            ].filter(Boolean).join(' ')}
            onMouseEnter={() => onHover?.(item.key)}
            onClick={onPick ? () => onPick(item.key) : undefined}
          >
            <span
              className="bar-fill"
              aria-hidden="true"
              /* Минимум в два процента: строка с ненулевой величиной
                 обязана быть видна полосой, иначе читатель принимает
                 её за пустую */
              style={{ width: item.fill > 0 ? `${Math.max(item.fill, 2)}%` : '0%' }}
            />
            <span className="bar-name" title={item.name}>{item.name}</span>
            <span className="bar-count tnum">{item.note}</span>
            <span className="bar-share tnum">{item.value}</span>
          </Row>
        );
      })}
    </div>
  );
}

/* ─────────────────── ВОРОНКА ОДНОЙ ПОЛОСОЙ ───────────────────

   Деньги, стоящие на каждом шаге, одной лентой. Вопрос к ней не
   «сколько именно», на него отвечают числа в строках ниже, а «где
   лежит основная масса»: одна лента показывает перекос воронки
   быстрее, чем четыре числа, которые нужно сложить в уме.

   Ступени одного тона, а не разные цвета.

   Сначала сегменты красились цветами этапов — теми же, что у колонок
   канбана. Логика была в том, чтобы «В процессе» опознавался по
   одному коду везде. На деле вышло четыре несвязанных цвета в блоке
   шириной в треть карточки: синий, голубой, фиолетовый и оранжевый
   спорили друг с другом и с лаймовым интерфейсом вокруг, а читать
   ленту это не помогало — порядок шагов и так задан сверху вниз.

   Ступени лаймового решают ту же задачу тише: яркая доля читается
   первой, дальние шаги гаснут, и вся лента остаётся одним предметом,
   а не четырьмя. Шкала общая с кольцами и легендами — rank-1…rank-5. */
export function StageBar({ rows, activeKey, onHover, onPick }) {
  return (
    <div className="stagebar" onMouseLeave={() => onHover?.(null)}>
      {rows.map((r, i) => (
        <button
          key={r.key}
          type="button"
          className={[
            'stagebar-seg',
            /* Ступень считается от конца списка: чем дальше шаг по
               воронке, тем заметнее его доля. Первая ступень шкалы —
               самая заметная в обеих темах (на тёмном фоне светлая,
               на светлом тёмная), поэтому «В процессе» выделяется
               сам собой, а свежие заявки гаснут. */
            `tone-${Math.max(1, Math.min(5, rows.length - i))}`,
            r.soft ? 'soft' : '',
            activeKey === r.key ? 'active' : '',
          ].filter(Boolean).join(' ')}
          style={{ flexGrow: r.total }}
          title={`${r.name}: ${r.count}`}
          aria-label={r.name}
          onMouseEnter={() => onHover?.(r.key)}
          onClick={() => onPick?.(r.key)}
        />
      ))}
    </div>
  );
}

/* ─────────────────── ДИНАМИКА: ДЕНЬГИ И ШТУКИ ───────────────────

   Две величины разной природы. Второй ряд нужен потому, что выручка
   сама по себе не отвечает на вопрос «продали больше или просто
   дороже»: она растёт и при меньшем числе машин.

   Раньше обе жили на одном поле с двумя шкалами — своя ось слева для
   денег, своя справа для штук. Это выглядит компактно и врёт: точка
   пересечения линии со столбиком ничего не значит, «линия выше
   столбиков» — тоже, потому что взаимное положение задаётся не
   данными, а тем, как подобраны обе шкалы. Достаточно поменять верх
   любой из них, и та же самая пара данных расскажет другую историю.

   Поэтому панели две, и у каждой ровно одна шкала. Ось времени общая,
   моменты стоят строго друг под другом, и сравнение по вертикали
   остаётся — а ложное сравнение по высоте исчезает. Перекрестье и
   подсказка тоже общие: читатель наводится на дату и получает обе
   величины разом, не целясь в конкретную линию. */

export function DualChart({ points, step, periodKey, onPick }) {
  const [ref, { width, height }] = useMeasure();
  const [hover, setHover] = useState(null);

  /* Названий панелей на поле нет: их различают единицы на осях —
     «млн» у выручки и целые числа у штук, — а подсказка при наведении
     называет обе величины прямо. Поэтому поля сверху и в просвете
     ужаты до воздуха, и вся высота уходит самим графикам. */
  const PAD = { top: 12, right: 14, bottom: 22, left: 56 };
  const GAP = 22;
  const SPLIT = 0.62;  // выручка — главный ряд, ей больше высоты

  const geom = useMemo(() => {
    if (!width || !height || points.length === 0) return null;

    const innerW = width - PAD.left - PAD.right;
    const plots = height - PAD.top - PAD.bottom - GAP;
    if (innerW <= 0 || plots <= 40) return null;

    const hA = plots * SPLIT;
    const hB = plots - hA;
    const baseA = PAD.top + hA;
    const topB = baseA + GAP;
    const baseB = topB + hB;

    const done = points.filter((p) => p.revenue !== null);
    const scaled = done.some((p) => p.revenue > 0);
    const money = niceScale(Math.max(...done.map((p) => p.revenue), 1));
    /* Шкала штук всегда целая: «2,5 автомобиля» на оси — бессмыслица */
    const peak = Math.max(...done.map((p) => p.count), 1);
    const unitTop = Math.max(2, Math.ceil(peak / 2) * 2);

    const slot = innerW / points.length;
    const barW = Math.max(2, Math.min(14, slot * 0.5));

    const xy = points.map((p, i) => ({
      ...p,
      // Точка стоит в середине своей корзины — там же, где столбик
      x: PAD.left + slot * (i + 0.5),
      y: p.revenue === null ? null : baseA - (p.revenue / money.top) * hA,
      barH: p.count === null ? 0 : (p.count / unitTop) * hB,
    }));

    const drawn = xy.filter((p) => p.y !== null);
    const line = drawn.length > 1 ? smoothPath(drawn) : '';
    const area = line
      ? `${line} L${drawn[drawn.length - 1].x.toFixed(1)} ${baseA} L${drawn[0].x.toFixed(1)} ${baseA} Z`
      : '';

    const gridA = money.values.slice(1).map((v) => ({
      y: baseA - (v / money.top) * hA,
      label: scaled ? formatBillions(v) : '',
    }));

    /* У нижней панели всего две отметки: она втрое ниже верхней, и
       четыре линии на такой высоте превращают её в сетку без данных */
    const gridB = [unitTop / 2, unitTop].map((v) => ({
      y: baseB - (v / unitTop) * hB,
      label: String(v),
    }));

    const fit = Math.max(2, Math.floor(innerW / 62));
    const every = Math.max(1, Math.ceil(xy.length / fit));
    const marks = xy.filter((_, i) => i % every === 0);

    return {
      xy, drawn, line, area, gridA, gridB, marks,
      innerW, hA, hB, baseA, topB, baseB, barW, slot,
    };
  }, [points, width, height]);

  /* Тот же приём, что на графике выручки: подсказка идёт за курсором,
     а не стоит прибитой к верхнему краю поля */
  const [dynPointer, setDynPointer] = useState(null);

  const at = (e) => {
    if (!geom) return null;
    const box = e.currentTarget.getBoundingClientRect();
    setDynPointer({
      x: ((e.clientX - box.left) / box.width) * 100,
      y: ((e.clientY - box.top) / box.height) * 100,
    });
    const i = Math.floor((e.clientX - box.left - PAD.left) / geom.slot);
    return geom.xy[Math.min(Math.max(i, 0), geom.xy.length - 1)] ?? null;
  };

  return (
    <div
      className="chart-wrap dual"
      ref={ref}
      onMouseMove={(e) => setHover(at(e))}
      onMouseLeave={() => {
        setHover(null);
        setDynPointer(null);
      }}
      onClick={(e) => {
        /* Открывать разбор пустой точки незачем: панель показала бы
           «сделок нет» — это и так видно по графику */
        const p = at(e);
        if (p && p.count > 0) onPick?.(p);
      }}
    >
      {geom ? (
        <svg className="chart" width={width} height={height}>
          <defs>
            <linearGradient id="dyn-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.20" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Панель каждая называет себя сама. Легенда с двумя ключами
              не нужна: ряд в панели один, и подпись над ним говорит
              то же самое, но без сопоставления цветов */}
          {geom.gridA.map((g) => (
            <line key={`ha-${g.y}`} className="chart-grid" x1={PAD.left} y1={g.y} x2={PAD.left + geom.innerW} y2={g.y} />
          ))}
          {geom.gridB.map((g) => (
            <line key={`hb-${g.y}`} className="chart-grid" x1={PAD.left} y1={g.y} x2={PAD.left + geom.innerW} y2={g.y} />
          ))}

          {/* Основания панелей — сплошные волосяные линии: столбикам
              нужна опора, иначе они висят в воздухе */}
          <line className="chart-base" x1={PAD.left} y1={geom.baseA} x2={PAD.left + geom.innerW} y2={geom.baseA} />
          <line className="chart-base" x1={PAD.left} y1={geom.baseB} x2={PAD.left + geom.innerW} y2={geom.baseB} />

          {/* Перекрестье общее на обе панели: наводятся на дату,
              а не на конкретный ряд */}
          {hover ? (
            <line className="chart-cross" x1={hover.x} y1={PAD.top - 4} x2={hover.x} y2={geom.baseB} />
          ) : null}

          {geom.line ? (
            <>
              <path key={`a-${periodKey}`} className="dyn-area reload" d={geom.area} />
              <path key={`l-${periodKey}`} className="chart-line reload" d={geom.line} />
            </>
          ) : null}

          {geom.xy.map((p) => (
            p.barH > 0 ? (
              <rect
                key={`b-${p.at}`}
                className={`dyn-bar${hover?.at === p.at ? ' active' : ''}`}
                x={p.x - geom.barW / 2}
                y={geom.baseB - p.barH}
                width={geom.barW}
                height={p.barH}
                rx="2"
              />
            ) : null
          ))}

          {geom.gridA.map((g) => (
            <text key={`ta-${g.y}`} className="chart-axis" x={PAD.left - 10} y={g.y + 3} textAnchor="end">{g.label}</text>
          ))}
          {geom.gridB.map((g) => (
            <text key={`tb-${g.y}`} className="chart-axis" x={PAD.left - 10} y={g.y + 3} textAnchor="end">{g.label}</text>
          ))}

          {geom.marks.map((p) => (
            <text key={`x-${p.at}`} className="chart-axis" x={p.x} y={height - 6} textAnchor="middle">
              {p.label}
            </text>
          ))}

          {hover && hover.y !== null ? (
            <circle className="chart-dot" cx={hover.x} cy={hover.y} r="4" />
          ) : null}
        </svg>
      ) : null}

      {/* Одна подсказка на обе панели: читатель наводится на дату и
          получает обе величины разом, не целясь в конкретный ряд.

          Цветных ключей здесь нет намеренно. В панели по одному ряду,
          различать нечего, а два одинаковых лаймовых штриха только
          изображали бы различие. Единицы говорят сами: «млн» — это
          выручка, «шт» — это машины. */}
      {hover && hover.revenue !== null ? (
        <div
          className="chart-tip dyn-tip"
          style={(() => {
            const at = dynPointer ?? { x: (hover.x / Math.max(width, 1)) * 100, y: 20 };
            const left = at.x > 60;
            const below = at.y < 34;
            return {
              left: `${at.x}%`,
              top: `${at.y}%`,
              transform: `translate(${left ? 'calc(-100% - 16px)' : '16px'}, ${below ? '16px' : 'calc(-100% - 16px)'})`,
            };
          })()}
        >
          <span className="chart-tip-date">{hover.label}</span>
          <span className="chart-tip-row">
            <b className="tnum">{formatBillions(hover.revenue)}</b>
            <i>выручка</i>
          </span>
          <span className="chart-tip-row">
            <b className="tnum">{hover.count} шт</b>
            <i>продано</i>
          </span>
        </div>
      ) : null}
    </div>
  );
}

/* ─────────────────── ВОРОНКА ───────────────────

   Горизонтальные ступени, а не сужающаяся труба. Труба красива, но
   врёт: площадь трапеции не пропорциональна числу сделок, и на глаз
   разница между этапами кажется меньше, чем есть. Длина полосы
   читается однозначно.

   Рядом с каждой ступенью — сколько сделок до неё не дошло, штуками
   и долей. Именно это и есть вопрос к воронке: не «сколько осталось»,
   а «где теряем сильнее».

   Необязательный шаг вынесен из лестницы отступом. Раньше он стоял
   в общем ряду, и его полоса оказывалась короче следующей: тест-драйв
   прошли 24, а до финансов дошёл 41 — воронка на глаз расширялась,
   будто клиенты взялись из ниоткуда. На самом деле тест-драйв просто
   пропускают, поэтому он и не ступень, а ответвление: меряется от
   своего основания и подписан «из 61». */

export function Funnel({ rows, activeKey, onPick }) {
  return (
    <div className="funnel">
      {rows.map((r) => (
        <button
          key={r.id}
          className={[
            'funnel-row',
            activeKey === r.id ? 'active' : '',
            r.count === 0 ? 'empty' : '',
            r.optional ? 'optional branch' : '',
          ].filter(Boolean).join(' ')}
          onClick={() => onPick?.(r)}
        >
          {/* Ступень — заливка строки, а не полоса под ней. Девять
              шагов по две строки каждый не помещались в столбец,
              и воронка уезжала под прокрутку — то есть переставала
              читаться целиком, хотя вся её польза именно в этом. */}
          <span
            className={`funnel-fill${r.id === 'sold' ? ' win' : ''}`}
            aria-hidden="true"
            style={{ width: `${Math.max(r.share, r.count > 0 ? 3 : 0)}%` }}
          />
          {/* Необязательный шаг помечен: без пометки его меньшее число
              читается как провал, хотя это просто пропуск этапа */}
          <span className="funnel-name">
            <span className="funnel-step">{r.name}</span>
            {r.optional ? <span className="funnel-opt">не для всех</span> : null}
          </span>
          {/* Потеря стоит перед числом, а число — крайним справа.

              Так главная величина шага заканчивает строку и все
              девять чисел выстраиваются в один столбец у правого
              края. Раньше между ними вклинивалась потеря, столбец
              ломался, и взгляд не мог пробежать воронку сверху вниз
              по одной вертикали. */}
          <span className="funnel-drop tnum">
            {r.optional
              ? <span className="funnel-of">из {r.base}</span>
              : r.lost > 0
                ? <>−{r.lost}<span className="funnel-drop-share"> {Math.round(r.lostShare)}%</span></>
                : ''}
          </span>
          <span className="funnel-count tnum">{r.count}</span>
        </button>
      ))}
    </div>
  );
}
