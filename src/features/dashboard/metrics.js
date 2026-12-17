import { CATALOG } from '../../data/catalog.js';
import { MONTHS_SHORT, daysIn, previousRange } from '../../lib/period.js';
import { dealScore, hasFeedback, SCORES } from '../deals/rating.js';
import { withCount, LEADS } from '../../lib/plural.js';

/* «4 новых заявок» — форма не сходится ни с одним числом. Склонения
   в проекте считаются, а не вписываются руками. */
const NEW_LEADS = ['новая заявка', 'новые заявки', 'новых заявок'];

/* Показатели дашборда.

   Всё считается из тех же сделок, что показаны в разделах: отдельного
   хранилища статистики нет. Цифра на дашборде и цифра в списке всегда
   сходятся, потому что это одна и та же цифра.

   Расчёты вынесены из компонентов — их можно проверить, ничего не
   отрисовывая, и они не пересчитываются при каждой перерисовке. */

const DAY = 86_400_000;

const startOfDay = (ms) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Дата закрытия сделки — для проданных и отказных */
const closedAt = (deal) =>
  deal.soldAt ?? deal.timeline[deal.timeline.length - 1]?.at ?? deal.createdAt;

/* ─────────────────── МЕТРИКИ ─────────────────── */

/* Окно спарклайнов. Две недели оказалось мало: у менеджера может не
   быть ни одной продажи за этот срок, и линия вырождалась в прямую —
   выглядело как сломанный график, хотя данные верные. */
const WINDOW = 30;

/** Разбивка по дням: сколько сделок было в работе на каждый день */
function activeByDay(deals, days = WINDOW) {
  const today = startOfDay(Date.now());

  return Array.from({ length: days }, (_, i) => {
    const day = today - (days - 1 - i) * DAY;
    // Сделка была в работе, если её завели до этого дня и ещё не закрыли
    return deals.filter((d) => {
      if (d.createdAt > day + DAY) return false;
      if (d.stage === 'sold' || d.stage === 'lost') return closedAt(d) > day;
      return true;
    }).length;
  });
}

/* Продажи нарастающим итогом.

   Продажи по отдельным дням давали ряд из нулей с редкими единицами:
   у менеджера бывает две сделки в месяц, и «столбик раз в неделю» не
   показывает ничего. Накопительная кривая растёт ступеньками — по ней
   видно и темп, и застой. */
function soldByDay(deals, days = WINDOW) {
  const today = startOfDay(Date.now());
  const sold = deals.filter((d) => d.stage === 'sold');

  return Array.from({ length: days }, (_, i) => {
    const until = today - (days - 1 - i) * DAY + DAY;
    return sold.filter((d) => closedAt(d) < until).length;
  });
}

/* Конверсия по дням, накопительно. Считать её за один день бессмысленно:
   при двух сделках в сутки она прыгает между 0 и 100 процентами.

   Знаменатель — заявки, а не закрытые сделки. Прежний вариант
   («продано ÷ продано плюс отказ») давал салону под девяносто
   процентов: отказы редки, а всё, что стоит в работе, в знаменатель
   не попадало вовсе. Для автосалона такая конверсия невозможна,
   и владелец, увидев её, перестаёт верить остальным числам. */
function conversionByDay(deals, days = WINDOW) {
  const today = startOfDay(Date.now());

  return Array.from({ length: days }, (_, i) => {
    const until = today - (days - 1 - i) * DAY + DAY;
    const leads = deals.filter((d) => d.createdAt < until);
    if (leads.length === 0) return 0;
    const won = leads.filter((d) => d.stage === 'sold').length;
    return Math.round((won / leads.length) * 100);
  });
}

/* Рейтинг по дням, накопительно.

   Средний балл за отдельный день — величина без смысла: выдач у
   менеджера две-три в месяц, и в дни без них среднее не определено,
   а в день с единственным отзывом оно равно этому отзыву. Поэтому
   ряд накопительный: на каждый день — средняя по всем оценкам,
   полученным к этому дню. Такая линия показывает то, что от рейтинга
   и нужно: держится он, растёт или проседает.

   Дни до первой оценки в ряд не попадают. Ноль там формально верен —
   рейтинга ещё не было, — но линия от этого превращалась в одну
   ступень от нуля до четырёх с хвостиком: весь размах шкалы уходил
   на этот скачок, а настоящее движение балла сжималось в полоску
   под верхним краем и переставало читаться. Линия начинается там,
   где появилась первая оценка. */
export function ratingByDay(deals, days = WINDOW) {
  const today = startOfDay(Date.now());
  const rated = deals.filter(hasFeedback);

  const full = Array.from({ length: days }, (_, i) => {
    const until = today - (days - 1 - i) * DAY + DAY;
    const got = rated.filter((d) => (d.rating.at ?? d.soldAt ?? 0) < until);
    if (got.length === 0) return 0;
    return got.reduce((sum, d) => sum + dealScore(d.rating), 0) / got.length;
  });

  const first = full.findIndex((v) => v > 0);
  return first < 0 ? [] : full.slice(first);
}

/** Изменение в процентах: вторая половина периода против первой */
function trend(series) {
  const half = Math.floor(series.length / 2);
  const before = series.slice(0, half).reduce((a, b) => a + b, 0);
  const after = series.slice(half).reduce((a, b) => a + b, 0);
  if (before === 0) return after > 0 ? 100 : 0;
  return Math.round(((after - before) / before) * 100);
}

/* Для накопительного ряда сравнение сумм бессмысленно: он растёт
   всегда. Считаем прирост за вторую половину против первой. */
function growthTrend(series) {
  const half = Math.floor(series.length / 2);
  const first = series[half] - series[0];
  const second = series[series.length - 1] - series[half];
  if (first === 0) return second > 0 ? 100 : 0;
  return Math.round(((second - first) / first) * 100);
}

export function metrics(deals) {
  const active = deals.filter((d) => !d.archived && d.stage !== 'lost' && d.stage !== 'sold');
  const sold = deals.filter((d) => d.stage === 'sold');
  const lost = deals.filter((d) => d.stage === 'lost');

  const activeSeries = activeByDay(deals);
  const soldSeries = soldByDay(deals);
  const convSeries = conversionByDay(deals);

  /* Конверсия лид→продажа: сколько пришедших к нам клиентов купили.
     Закрытые сделки в знаменателе оставляют за скобками всех, кто
     сейчас в работе, и завышают показатель в разы. */
  const closed = sold.length + lost.length;
  const conversion = deals.length ? Math.round((sold.length / deals.length) * 100) : 0;
  const rating = ratingMetric(deals);

  return [
    {
      id: 'active',
      title: 'Активные сделки',
      value: active.length,
      unit: '',
      series: activeSeries,
      trend: trend(activeSeries),
      note: `${withCount(deals.filter((d) => d.stage === 'new' && !d.archived).length, NEW_LEADS)}`,
    },
    {
      id: 'sold',
      title: 'Успешные сделки',
      value: sold.length,
      unit: '',
      series: soldSeries,
      trend: growthTrend(soldSeries),
      note: `${(sold.reduce((sum, d) => sum + (d.price ?? 0), 0) / 1e9).toFixed(1).replace('.', ',')} млрд сум`,
    },
    {
      id: 'kpi',
      title: 'Конверсия',
      value: conversion,
      unit: '%',
      series: convSeries,
      trend: trend(convSeries),
      note: `${sold.length} из ${withCount(deals.length, LEADS)}`,
    },
    rating,
  ];
}

/* Плитка рейтинга.

   Изменение считается в баллах, а не в процентах, как у трёх соседей.
   «Рейтинг вырос на 7%» требует от читателя пересчёта обратно в балл,
   чтобы понять, много это или мало, — а «+0,3» и есть ответ, в тех же
   единицах, что и само число. Проценты здесь к тому же врут масштабом:
   шкала начинается не с нуля, и подъём с 4,2 до 4,5 — это семь
   процентов от числа, но почти треть того запаса, что вообще
   оставался до пятёрки.

   Сравнение идёт с началом окна. Разбивать месяц пополам, как у
   накопительных рядов, здесь нельзя: у менеджера за полмесяца может
   не быть ни одной выдачи, и обе половины показали бы одно и то же. */
function ratingMetric(deals) {
  const series = ratingByDay(deals);
  const now = series.at(-1) ?? 0;
  const before = series[0] ?? 0;
  const count = deals.filter(hasFeedback).length;

  return {
    id: 'rating',
    title: 'Рейтинг',
    // Балл печатается запятой, как все дробные числа в проекте
    value: count ? now.toFixed(1).replace('.', ',') : '—',
    unit: count ? ' / 5' : '',
    series,
    /* Изменение в баллах, а не в процентах, — плитка это помечает
       и рисует знак сама */
    trend: count ? Number((now - before).toFixed(1)) : 0,
    trendUnit: 'points',
    note: count ? withCount(count, SCORES) : 'оценок пока нет',
  };
}

/* ─────────────────── ВЫРУЧКА ─────────────────── */

/* Крупность точки подбирается по длине периода.

   Триста шестьдесят пять точек в карточке шириной в девятьсот пикселей
   превращаются в частокол: соседние дни стоят в двух пикселях друг от
   друга, и линия читается как шум. Поэтому длинные периоды укрупняются
   до недель, очень длинные — до календарных месяцев.

   Границы для переключения выбраны так, чтобы точек всегда оставалось
   от десятка до семидесяти: меньше — график вырождается в ломаную из
   трёх отрезков, больше — сливается. */
const stepFor = (days) => (days > 400 ? 'month' : days > 62 ? 'week' : 'day');

/* Корзины периода. Календарный месяц нельзя выразить числом дней —
   их 28, 30 или 31, — поэтому шаг задан не длиной, а правилом перехода
   к следующей корзине. */
function buckets(range, step) {
  const from = startOfDay(range.from);
  const last = startOfDay(range.to);
  const out = [];

  if (step === 'month') {
    const d = new Date(from);
    let cur = new Date(d.getFullYear(), d.getMonth(), 1);
    while (cur.getTime() <= last) {
      const next = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
      out.push({ at: cur.getTime(), end: next.getTime() });
      cur = next;
    }
    return out;
  }

  const size = (step === 'week' ? 7 : 1) * DAY;
  for (let at = from; at <= last; at += size) out.push({ at, end: at + size });
  return out;
}

/* Подпись точки на оси. У недельных и дневных корзин это дата начала,
   у месячных — месяц с годом: «5 авг» для месяца ни о чём не говорит,
   когда на оси стоят соседние годы. */
function bucketLabel(at, step) {
  const d = new Date(at);
  if (step === 'month') return `${MONTHS_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

/**
 * Выручка по проданным автомобилям за произвольный период.
 *
 * Период всегда берётся целиком, включая ещё не наступившие дни: если
 * выбран текущий месяц, ось идёт до тридцать первого числа, даже когда
 * сегодня двадцатое. Иначе график менял бы ширину по мере того, как
 * идёт месяц, и сравнить его с прошлым было бы не с чем.
 *
 * Будущие корзины получают value: null, а не ноль. Ноль — это «продаж
 * не было», и рисовать его там, где день ещё не наступил, значит врать:
 * линия падала бы до нуля в середине месяца.
 */
export function seriesBuckets(range, now = Date.now()) {
  const step = stepFor(daysIn(range));
  const today = startOfDay(now);

  return {
    step,
    /* Корзина считается будущей, только если она начинается позже
       сегодняшнего дня. Та, внутри которой мы находимся, показывает
       накопленное — это настоящие деньги, а не прогноз */
    list: buckets(range, step).map(({ at, end }) => ({
      at,
      end,
      label: bucketLabel(at, step),
      future: at > today,
    })),
  };
}

export function revenueSeries(deals, range, now = Date.now()) {
  const { step, list } = seriesBuckets(range, now);
  const sold = deals.filter((d) => d.stage === 'sold' && d.price);

  const points = list.map(({ at, end, label, future: isFuture }) => ({
    at,
    label,
    value: isFuture
      ? null
      : sold
        .filter((d) => {
          const closed = startOfDay(closedAt(d));
          return closed >= at && closed < end;
        })
        .reduce((sum, d) => sum + d.price, 0),
  }));

  const total = points.reduce((sum, p) => sum + (p.value ?? 0), 0);
  // Весь период в будущем — показывать нечего, но ось остаётся
  const future = points.length > 0 && points.every((p) => p.value === null);

  /* Сравнение с таким же отрезком, стоящим вплотную перед выбранным.

     Если в прошлом отрезке продаж не было, процент не считаем: рост
     «с нуля» всегда бесконечный и ничего не сообщает. */
  const prev = previousRange(range);
  const prevTotal = sold
    .filter((d) => {
      const closed = startOfDay(closedAt(d));
      return closed >= startOfDay(prev.from) && closed <= startOfDay(prev.to);
    })
    .reduce((sum, d) => sum + d.price, 0);

  return {
    points,
    total,
    step,
    /* У будущего периода сравнивать нечего: ноль продаж там не результат,
       а отсутствие данных, и «−100%» было бы прямой неправдой */
    change: !future && prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : null,
    /* Период задаётся датами, а не именем, поэтому пояснение общее:
       «к прошлому месяцу» было бы неправдой для произвольного отрезка */
    compare: 'к предыдущему периоду',
    future,
  };
}

/* ─────────────────── ТОП МОДЕЛЕЙ ─────────────────── */

/**
 * Доли моделей среди проданных. Возвращает все модели, но первые пять
 * помечены: диаграмма показывает их, остальные складываются в «прочие».
 */
export function topModels(deals, limit = 5) {
  const sold = deals.filter((d) => d.stage === 'sold');
  const total = sold.length;

  const counts = CATALOG.map((car) => {
    const items = sold.filter((d) => d.car === car.model);
    return {
      model: car.model,
      photoKey: car.photoKey,
      count: items.length,
      revenue: items.reduce((sum, d) => sum + (d.price ?? 0), 0),
      share: total ? (items.length / total) * 100 : 0,
    };
  })
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count || b.revenue - a.revenue);

  return {
    total,
    top: counts.slice(0, limit),
    rest: counts.slice(limit),
    all: counts,
  };
}

/* ─────────────────── СПИСКИ ─────────────────── */

/** Новые заявки — те, с кем нужно связаться */
export const newLeads = (deals) =>
  deals
    .filter((d) => d.stage === 'new' && !d.archived)
    .sort((a, b) => a.createdAt - b.createdAt);

/* Ближайшие визиты клиентов: встречи, тест-драйвы и выдачи.

   Выдача — такой же назначенный визит, как встреча: клиент приезжает
   в конкретное время, и держать её в другом месте значит заставлять
   менеджера смотреть в два списка. */
export const upcomingMeetings = (deals) =>
  deals
    .filter((d) => {
      if (d.archived) return false;
      if (d.stage === 'meeting' || d.stage === 'td') return true;
      return d.stage === 'process' && d.subStage === 'handover' && d.handoverDate;
    })
    .map((d) => {
      const at =
        d.stage === 'td' ? d.testDrive?.at : d.stage === 'meeting' ? d.meeting : d.handoverDate;
      return { deal: d, at: new Date(at) };
    })
    .filter((x) => !Number.isNaN(+x.at))
    .sort((a, b) => a.at - b.at);
