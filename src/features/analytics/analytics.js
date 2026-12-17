import { TIMELINE, LOST_REASONS, SOURCES, STAGES } from '../../data/model.js';
import { priceFrom } from '../../data/catalog.js';

/* Колонки воронки без «Продана»: блок «Деньги в работе» показывает
   незакрытые сделки, а проданная из работы уже вышла */
const FUNNEL_STAGES = STAGES.filter((s) => s.id !== 'sold');
import { currentStep } from '../deals/actions.js';
import { startOfDay, endOfDay, previousRange } from '../../lib/period.js';

/* Расчёты раздела «Аналитика».

   Всё считается из тех же сделок, что видит менеджер на доске: отдельного
   хранилища статистики нет, поэтому цифра в аналитике и цифра в списке
   всегда сходятся.

   Главная тонкость раздела — по какой дате отбирать сделки. Единой
   правильной нет, и попытка обойтись одной даёт неверные цифры:

   • Воронка и источники лидов отвечают на вопрос «кто к нам пришёл»,
     поэтому отбираются по дате создания заявки. Сделка, заведённая
     в июле и закрытая в августе, — июльский лид.
   • Продажи, отказы, конверсия и выручка отвечают на «чем кончилось»,
     поэтому отбираются по дате закрытия. Та же сделка — августовская
     продажа.

   Одна сделка может попасть в оба среза, и это не ошибка: она
   действительно и пришла, и закрылась, просто в разные месяцы. */

const isClosed = (d) => d.stage === 'sold' || d.stage === 'lost';
const isActive = (d) => !d.archived && !isClosed(d);

export const closedAt = (deal) =>
  deal.soldAt ?? deal.timeline[deal.timeline.length - 1]?.at ?? deal.createdAt;

const within = (at, range) => at >= startOfDay(range.from) && at <= endOfDay(range.to);

export const createdIn = (deals, range) => deals.filter((d) => within(d.createdAt, range));
export const closedIn = (deals, range) => deals.filter((d) => isClosed(d) && within(closedAt(d), range));

/* ─────────────────── ВОРОНКА ───────────────────

   Не «сколько стоит на этапе прямо сейчас», а «сколько сделок этот этап
   прошло». Мгновенный срез воронкой не является: он показывает затор
   в текущий момент, а не то, где теряются клиенты.

   Прохождение определяется по таймлайну — по нему видно и то, что
   сделка уже ушла дальше, и то, что она закрылась, не дойдя. */
export function funnel(deals) {
  const steps = TIMELINE.filter((s) => s.id !== 'sold');

  const passed = (deal, stepId) => {
    if (deal.timeline.some((e) => e.stage === stepId)) return true;
    // Заявка есть у всех: сделка не может появиться, минуя первый шаг
    return stepId === 'new';
  };

  const rows = steps.map((step) => ({
    id: step.id,
    name: step.name,
    optional: Boolean(step.optional),
    count: deals.filter((d) => passed(d, step.id)).length,
  }));

  rows.push({
    id: 'sold',
    name: 'Продана',
    optional: false,
    count: deals.filter((d) => d.stage === 'sold').length,
  });

  const top = rows[0]?.count || 1;

  /* Потеря считается к предыдущему обязательному шагу.

     Тест-драйв проходят не все — его пропускают и едут оформляться
     сразу. Если считать потерю к нему, следующий шаг оказывается
     «больше предыдущего», и воронка показывает мнимый прирост
     клиентов там, где на самом деле просто пропущенный этап. */
  let previous = null;
  return rows.map((r) => {
    const base = previous;
    const lost = base === null ? 0 : Math.max(0, base - r.count);
    if (!r.optional) previous = r.count;

    return {
      ...r,
      base,
      /* Обязательный шаг меряется от вершины воронки — так полосы
         складываются в убывающую лестницу. Необязательный меряется
         от своего основания: тест-драйв это не сужение воронки,
         а ответвление, и «24 из 61 съездили» — осмысленное число,
         тогда как «24 из 76» сравнивает его с чужой базой. */
      share: r.optional
        ? (base ? (r.count / base) * 100 : 0)
        : (r.count / top) * 100,
      lost: r.optional ? 0 : lost,
      /* Доля потери, а не только штуки. Пятнадцать из семидесяти
         шести и пять из четырнадцати — это 20% и 36%: по абсолютным
         числам худший шаг выглядит лучшим. */
      lostShare: r.optional || !base ? 0 : (lost / base) * 100,
    };
  });
}

/* ─────────────────── ДИНАМИКА ───────────────────

   Выручка и штуки на одном поле. Разные единицы намеренно: вопрос
   «продали больше или дороже» без второй линии не разрешается —
   выручка растёт и когда машин продано меньше, но подороже. */
export function dynamics(deals, range, step, buckets) {
  const sold = deals.filter((d) => d.stage === 'sold');

  return buckets.map(({ at, end, label, future }) => {
    const items = future
      ? []
      : sold.filter((d) => {
        const closed = startOfDay(closedAt(d));
        return closed >= at && closed < end;
      });

    return {
      at,
      end,
      label,
      revenue: future ? null : items.reduce((sum, d) => sum + (d.price ?? 0), 0),
      count: future ? null : items.length,
    };
  });
}

/* ─────────────────── ДОЛИ ─────────────────── */

/** Откуда пришли заявки. Справочник целиком — пустой источник тоже ответ */
export function bySource(deals) {
  return SOURCES.map((name) => ({
    key: name,
    name,
    count: deals.filter((d) => d.source === name).length,
  }))
    .sort((a, b) => b.count - a.count);
}

/** Почему отказались. Порядок по справочнику: строки не должны прыгать */
export function byReason(lost) {
  const rows = LOST_REASONS.map((name) => ({
    key: name,
    name,
    count: lost.filter((d) => d.lostReason === name).length,
  }));

  const noReason = lost.filter((d) => !d.lostReason).length;
  if (noReason) rows.push({ key: 'none', name: 'Без причины', count: noReason });

  return rows;
}

/* Что продаётся — и на сколько.

   Штуки одни ничего не различают: при десяти продажах на пять моделей
   выходит по две на каждую, и любая диаграмма показывает пять равных
   долей. Деньги различают сразу — Han за 445 миллионов и Seagull за 178
   это разные машины для салона, хотя в штуках они одинаковы.

   Поэтому сортировка по выручке, а не по количеству: список отвечает
   на вопрос «что нас кормит», а не «что чаще мелькает». */
export function byModel(sold, limit = 5) {
  const acc = {};

  for (const d of sold) {
    const row = acc[d.car] ?? (acc[d.car] = { key: d.car, name: d.car, count: 0, revenue: 0 });
    row.count += 1;
    row.revenue += d.price ?? 0;
  }

  return Object.values(acc)
    .sort((a, b) => b.revenue - a.revenue || b.count - a.count)
    .slice(0, limit);
}

/* ─────────────────── ИСТОЧНИКИ: НЕ ОБЪЁМ, А ТОЛК ───────────────────

   Доля заявок отвечает на «откуда их больше», но решения из неё не
   следует: рекламный бюджет двигают не туда, откуда много звонков,
   а туда, откуда приходят покупатели. «Instagram — 20% заявок» и
   «Instagram — 20% заявок, из которых купил один» это разные новости.

   Обе величины нужны рядом, поэтому строка несёт и объём, и конверсию:
   порядок задаётся объёмом — крупные источники сверху, — а длина
   полосы конверсией, чтобы слабый источник было видно по короткой
   полосе, даже когда заявок он даёт много.

   Продажи считаются среди тех же заявок периода, что и в плитке
   конверсии: суммы по источникам складываются ровно в её числитель. */
export function sourceConversion(deals, range) {
  const leads = createdIn(deals, range);

  const items = SOURCES.map((name) => {
    const own = leads.filter((d) => d.source === name);
    const sold = own.filter((d) => d.stage === 'sold').length;

    return {
      key: name,
      name,
      leads: own.length,
      sold,
      rate: own.length ? (sold / own.length) * 100 : 0,
    };
  }).sort((a, b) => b.leads - a.leads || a.name.localeCompare(b.name));

  return {
    total: leads.length,
    sold: items.reduce((sum, r) => sum + r.sold, 0),
    items,
  };
}

/* ─────────────────── ДЕНЬГИ В РАБОТЕ ───────────────────

   Сколько сделок сейчас в воронке и на какую сумму. Периоду этот блок
   не подчиняется намеренно: «в работе» — это положение дел на сейчас,
   а не итог отрезка, и фильтровать его датами значило бы показывать
   деньги, которых в воронке уже нет.

   Суммы двух сортов, и смешивать их молча нельзя.

   Подтверждённая — там, где клиент выбрал комплектацию: цена зафиксирована
   в сделке, и меняться она уже не будет. Оценочная — там, где известна
   только модель: у заявки и встречи комплектации ещё нет, и взять цену
   неоткуда, кроме каталога. Берётся минимальная по модели — та самая
   «от», которую салон печатает в прайсе, то есть заведомо нижняя
   граница: комплектацию дешевле начальной клиент не выберет.

   Прочерк вместо оценки честнее только на первый взгляд. Заявка на Tang
   и заявка на Seagull — это разные деньги в воронке, и показывать их
   одинаковым прочерком значит терять то немногое, что уже известно.
   Поэтому оценка показывается, но помечена знаком «≈» и посчитана
   отдельно: читатель всегда видит, сколько в сумме твёрдого, а сколько
   прикидки. */
export function pipeline(deals) {
  const active = deals.filter(isActive);

  const rows = FUNNEL_STAGES.map(({ id, name, color }) => {
    const own = active.filter((d) => d.stage === id);
    const firm = own.filter((d) => d.price).reduce((sum, d) => sum + d.price, 0);
    const guess = own.filter((d) => !d.price).reduce((sum, d) => sum + priceFrom(d.car), 0);

    return {
      key: id,
      name,
      color,
      count: own.length,
      firm,
      guess,
      total: firm + guess,
      /* «≈» ставится, как только в строке есть хоть одна сделка без
         зафиксированной цены: её сумма тогда частично прикидка,
         и показывать такой итог точным числом нельзя */
      estimated: guess > 0,
      /* А приглушается строка только когда твёрдого в ней нет вовсе:
         одна прикидка среди восьми подтверждённых не повод гасить
         весь этап */
      soft: firm === 0 && guess > 0,
    };
  }).filter((r) => r.count > 0);

  const firm = rows.reduce((sum, r) => sum + r.firm, 0);
  const guess = rows.reduce((sum, r) => sum + r.guess, 0);

  return {
    count: active.length,
    priced: active.filter((d) => d.price).length,
    firm,
    guess,
    total: firm + guess,
    rows,
  };
}

/* Доли для кольца. Считаются от суммы показанных категорий, а не от
   общего числа сделок: иначе проценты в легенде не складываются в сто
   и выглядят как ошибка расчёта. */
export function withShare(rows) {
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  return {
    total,
    items: rows
      .filter((r) => r.count > 0)
      .map((r) => ({ ...r, model: r.name, share: total ? (r.count / total) * 100 : 0 })),
  };
}

/* ─────────────────── СВОДКА ─────────────────── */

export function summaryOf(deals, range) {
  const closed = closedIn(deals, range);
  const sold = closed.filter((d) => d.stage === 'sold');
  const lost = closed.filter((d) => d.stage === 'lost');
  const revenue = sold.reduce((sum, d) => sum + (d.price ?? 0), 0);

  /* Конверсия считается от заявок, а не от закрытых сделок.

     Раньше здесь стояло «продано ÷ (продано + отказ)», и салон получал
     88%: отказы в демо редки, а сделки, застрявшие в работе, в знаменатель
     не попадали вовсе. Для автосалона такая цифра невозможна — владелец
     видит её и перестаёт верить остальным числам на экране.

     Настоящая конверсия отвечает на вопрос «сколько пришедших к нам
     клиентов купили», поэтому и знаменатель — заявки периода, а не то,
     что успело закрыться. Числитель при этом берётся из тех же заявок:
     иначе доля считалась бы от одной базы, а число продаж показывалось
     от другой, и воронка внизу экрана расходилась бы с плиткой наверху.

     Прежняя величина никуда не делась — она называется «доля выигранных
     среди закрытых», лежит в closedWinRate и показывается в разборе. */
  const leads = createdIn(deals, range);
  const wonOfLeads = leads.filter((d) => d.stage === 'sold');

  return {
    closed,
    sold,
    lost,
    revenue,
    leads,
    wonOfLeads,
    active: deals.filter(isActive).length,
    conversion: leads.length ? Math.round((wonOfLeads.length / leads.length) * 100) : 0,
    closedWinRate: closed.length ? Math.round((sold.length / closed.length) * 100) : 0,
    average: sold.length ? Math.round(revenue / sold.length) : 0,
  };
}

/* ─────────────────── ПЛИТКИ ПОКАЗАТЕЛЕЙ ───────────────────

   Голое число не говорит, хорошо это или плохо. «83%» — много или
   мало? Ответ даёт только сравнение, поэтому у плитки есть изменение
   к прошлому периоду и форма ряда за текущий.

   Сравнение идёт с предыдущим отрезком такой же длины, а не с первой
   половиной текущего, как на дашборде. Причина в том, что период
   здесь выбирает сам пользователь: «против июля» — понятный ответ,
   а «вторая половина против первой» зависит от того, где он поставил
   границу, и при сдвиге периода на день меняется без причины. */

const relative = (now, before) => {
  /* Роста «с нуля» в процентах не бывает: делить не на что. Считаем
     появление величины за сто процентов, а её отсутствие в обоих
     периодах — за отсутствие изменений. */
  if (before === 0) return now > 0 ? 100 : 0;
  return Math.round(((now - before) / before) * 100);
};

export function tileStats(deals, range, buckets) {
  const now = summaryOf(deals, range);
  const before = summaryOf(deals, previousRange(range));

  /* Ряд накопительный, а не подневный.

     Месяц даёт три десятка корзин, в которых умещается пяток сделок:
     подневный ряд превращается в частокол одиночных пиков от нуля —
     красиво в динамике на большом графике, но в линии высотой
     в тридцать пикселей это шум, из которого формы не прочитать.
     Накопленный итог показывает то, что от такой линии и нужно:
     набирали ровно или рывками, и к концу периода вышли выше
     или ниже. */
  let soldTotal = 0;
  let revenueTotal = 0;
  let leadsTotal = 0;
  let wonTotal = 0;

  const shape = buckets.map(({ at, end }) => {
    const closed = deals.filter(
      (d) => isClosed(d) && closedAt(d) >= at && closedAt(d) <= end
    );
    const sold = closed.filter((d) => d.stage === 'sold');
    soldTotal += sold.length;
    revenueTotal += sold.reduce((sum, d) => sum + (d.price ?? 0), 0);

    /* Конверсия набирается по заявкам, а не по закрытым сделкам —
       линия под плиткой обязана рассказывать ту же историю, что
       и само число над ней */
    const leads = deals.filter((d) => d.createdAt >= at && d.createdAt <= end);
    leadsTotal += leads.length;
    wonTotal += leads.filter((d) => d.stage === 'sold').length;

    return {
      sold: soldTotal,
      revenue: revenueTotal,
      average: soldTotal ? revenueTotal / soldTotal : 0,
      conversion: leadsTotal ? (wonTotal / leadsTotal) * 100 : 0,
    };
  });

  return {
    conversion: {
      trend: relative(now.conversion, before.conversion),
      series: shape.map((b) => b.conversion),
      was: before.conversion,
    },
    sold: {
      trend: relative(now.sold.length, before.sold.length),
      series: shape.map((b) => b.sold),
      was: before.sold.length,
    },
    revenue: {
      trend: relative(now.revenue, before.revenue),
      series: shape.map((b) => b.revenue),
      was: before.revenue,
    },
    average: {
      trend: relative(now.average, before.average),
      series: shape.map((b) => b.average),
      was: before.average,
    },
  };
}

/* ─────────────────── РАЗБОР ВЫБОРА ───────────────────

   Правая панель получает не готовый список, а описание выбора: вид
   и ключ. Список собирается здесь — тогда он всегда согласован
   с текущим периодом, а панели не нужно знать, как считается раздел. */
export function dealsOf(insight, { own, salon, range }) {
  if (!insight) return [];
  const { kind, key } = insight;

  if (kind === 'stage') {
    const inFunnel = createdIn(own, range);
    if (key === 'sold') return inFunnel.filter((d) => d.stage === 'sold');
    return inFunnel.filter(
      (d) => d.timeline.some((e) => e.stage === key) || (key === 'new')
    );
  }

  if (kind === 'source') return createdIn(salon, range).filter((d) => d.source === key);

  if (kind === 'reason') {
    const lost = closedIn(salon, range).filter((d) => d.stage === 'lost');
    return key === 'none' ? lost.filter((d) => !d.lostReason) : lost.filter((d) => d.lostReason === key);
  }

  if (kind === 'model') {
    return closedIn(salon, range).filter((d) => d.stage === 'sold' && d.car === key);
  }

  if (kind === 'day') {
    const at = Number(key);
    return closedIn(own, range).filter(
      (d) => d.stage === 'sold' && startOfDay(closedAt(d)) >= at && startOfDay(closedAt(d)) < insight.end
    );
  }

  /* Плитки верхнего ряда. У конверсии знаменатель — заявки периода,
     у продаж, выручки и среднего чека — сделки, закрытые в периоде.
     Разные ключи при одном виде нужны и для того, чтобы переход от
     одной плитки к другой не считался повторным кликом по той же:
     оболочка снимает выбор, когда вид и ключ совпали. */
  if (kind === 'conversion') {
    if (key === 'all') return createdIn(own, range);
    return closedIn(own, range).filter((d) => d.stage === 'sold');
  }

  /* Деньги в работе: срез не по периоду, а по текущему состоянию —
     блок показывает то, что в воронке прямо сейчас */
  if (kind === 'pipeline') return own.filter(isActive).filter((d) => d.stage === key);

  return [];
}

export { currentStep, isActive };
