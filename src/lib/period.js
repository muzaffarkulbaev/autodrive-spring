/* Период отчёта — отрезок из двух дат.

   Раньше периоды задавались фиксированными кнопками «неделя / месяц /
   год», и любая из них означала «последние N дней от сегодня». Для
   отчёта это неудобно: «месяц» — это календарный месяц с первого числа,
   а не тридцать дней назад, и сравнивать сдвинутые окна между собой
   нельзя.

   Здесь период — всегда пара дат, включительно с обоих концов. Пресеты
   лишь готовые способы её получить, а не отдельный вид периода: выбрав
   «Этот месяц», пользователь получает те же from/to, что мог бы
   отметить в календаре руками. */

export const DAY = 86_400_000;

export const startOfDay = (ms) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Конец суток — последняя миллисекунда. Нужен при сравнении «попало ли» */
export const endOfDay = (ms) => startOfDay(ms) + DAY - 1;

export const sameDay = (a, b) => startOfDay(a) === startOfDay(b);

/* Неделя начинается с понедельника: getDay() считает от воскресенья */
export const startOfWeek = (ms) => {
  const d = new Date(startOfDay(ms));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
};

export const startOfMonth = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
};

export const endOfMonth = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getTime();
};

export const daysIn = (range) =>
  Math.round((startOfDay(range.to) - startOfDay(range.from)) / DAY) + 1;

/** Предыдущий отрезок такой же длины, стоящий вплотную перед текущим */
export const previousRange = (range) => {
  const len = daysIn(range);
  const to = startOfDay(range.from) - DAY;
  return { from: to - (len - 1) * DAY, to };
};

export const MONTHS_SHORT = [
  'янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек',
];

export const MONTHS_FULL = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

const dayMonth = (ms) => {
  const d = new Date(ms);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
};

/* Подпись на кнопке.

   Год пишется один раз в конце, а не у каждой даты: «1 авг 2026 —
   31 авг 2026» вдвое длиннее и ничего не добавляет. Если концы
   в разных годах, год ставится у обоих — иначе непонятно, к какому
   из них относится.

   Период в один день показывается одной датой: «26 авг 2026 —
   26 авг 2026» читается как ошибка. */
export function formatRange(range) {
  const from = new Date(range.from);
  const to = new Date(range.to);
  const yTo = to.getFullYear();

  if (sameDay(range.from, range.to)) return `${dayMonth(range.from)} ${yTo}`;

  if (from.getFullYear() !== yTo) {
    return `${dayMonth(range.from)} ${from.getFullYear()} — ${dayMonth(range.to)} ${yTo}`;
  }

  return `${dayMonth(range.from)} — ${dayMonth(range.to)} ${yTo}`;
}

/* ─────────────────── ПРЕСЕТЫ ───────────────────

   Готовые отрезки. Считаются функцией, а не константой: приложение
   может быть открыто через полночь, и «Сегодня», посчитанное при
   загрузке модуля, к утру означало бы вчера. */

export const PRESETS = [
  {
    id: 'today',
    name: 'Сегодня',
    range: (now) => ({ from: startOfDay(now), to: startOfDay(now) }),
  },
  {
    id: 'yesterday',
    name: 'Вчера',
    range: (now) => ({ from: startOfDay(now) - DAY, to: startOfDay(now) - DAY }),
  },
  {
    /* Неделя целиком, включая ещё не наступившие дни: это календарный
       отрезок, а линия на графике всё равно обрывается на сегодня */
    id: 'week',
    name: 'Эта неделя',
    range: (now) => ({ from: startOfWeek(now), to: startOfWeek(now) + 6 * DAY }),
  },
  {
    id: 'last7',
    name: 'Последние 7 дней',
    range: (now) => ({ from: startOfDay(now) - 6 * DAY, to: startOfDay(now) }),
  },
  {
    id: 'last28',
    name: 'Последние 28 дней',
    range: (now) => ({ from: startOfDay(now) - 27 * DAY, to: startOfDay(now) }),
  },
  {
    id: 'month',
    name: 'Этот месяц',
    range: (now) => ({ from: startOfMonth(now), to: endOfMonth(now) }),
  },
  {
    id: 'lastMonth',
    name: 'Прошлый месяц',
    range: (now) => {
      const prev = startOfMonth(now) - DAY;
      return { from: startOfMonth(prev), to: endOfMonth(prev) };
    },
  },
  {
    id: 'year',
    name: 'Этот год',
    range: (now) => {
      const y = new Date(now).getFullYear();
      return { from: new Date(y, 0, 1).getTime(), to: new Date(y, 11, 31).getTime() };
    },
  },
];

/* Период по умолчанию — скользящие 28 дней, а не календарный месяц.

   Месяц целиком выглядит убедительно только к его середине. Второго
   числа он даёт двухдневное окно: графики почти пустые, воронка
   стоит на паре сделок, и раздел выглядит сломанным, хотя данные
   в порядке — их просто ещё не накопилось. Скользящее окно всегда
   одной длины, поэтому картина не зависит от того, в какой день
   месяца открыли программу.

   Календарный месяц никуда не делся, он остался в списке пресетов
   первым же кликом. */
export const DEFAULT_PRESET = 'last28';

export const presetRange = (id, now = Date.now()) =>
  (PRESETS.find((p) => p.id === id) ?? PRESETS.find((p) => p.id === DEFAULT_PRESET)).range(now);

export const defaultRange = (now = Date.now()) => presetRange(DEFAULT_PRESET, now);

/* Какой пресет соответствует отрезку — чтобы подсветить строку в списке
   после того, как период выбрали руками в календаре. Сравниваются
   готовые границы: пресет, попавший в те же даты, и есть выбранный. */
export function matchPreset(range, now = Date.now()) {
  return PRESETS.find((p) => {
    const r = p.range(now);
    return sameDay(r.from, range.from) && sameDay(r.to, range.to);
  })?.id ?? null;
}

export const sameRange = (a, b) =>
  Boolean(a) && Boolean(b) && sameDay(a.from, b.from) && sameDay(a.to, b.to);

/** Сетка месяца, начинающаяся с понедельника — шесть полных недель */
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const shift = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - shift);

  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}
