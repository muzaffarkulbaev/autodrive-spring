import { SUB_STAGES, stageName, payName } from '../../data/model.js';
import { dueAt } from './priority.js';

/* Как сделка превращается в то, что видно на карточке. */

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/** Дата в компактном виде: «12 авг» или «12 авг, 14:00» */
export function formatDate(value, withTime = false) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(+d)) return '';
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  if (!withTime) return base;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${base}, ${hh}:${mm}`;
}

/* Цены здесь — сотни миллионов сумов. Целиком они не помещаются на
   карточке и превращают колонку в стену цифр, поэтому в канбане цена
   сокращённая, а точная сумма показывается в панели деталей. */
export function formatPriceShort(price) {
  if (!price) return null;
  const mln = price / 1_000_000;
  /* Свыше тысячи миллионов переходим на миллиарды.

     «12416 млн» читатель вынужден пересчитывать в уме, спотыкаясь
     о разряды: цена одной машины и сумма всей воронки записаны одной
     единицей, хотя отличаются в тридцать раз. Порог ровно на тысяче,
     а не на трёх знаках: до него миллионы привычнее — цена машины
     в салоне так и называется. */
  if (mln >= 1000) return `${(mln / 1000).toFixed(1).replace('.', ',')} млрд`;
  if (mln >= 100) return `${Math.round(mln)} млн`;
  return `${mln.toFixed(1).replace('.', ',')} млн`;
}

export const formatPriceFull = (price) =>
  price ? `${new Intl.NumberFormat('ru-RU').format(price)} сум` : '—';

/* Дата, которая важна для сделки прямо сейчас.

   Для сделок в работе это срок следующего шага — тот самый, по которому
   считается просрочка и приоритет. Раньше здесь показывалась дата
   заведения заявки, а красным подсвечивался просроченный срок этапа:
   получалось, что видно одно, а подсвечивается другое, и две одинаковые
   даты выглядели по-разному без всякой видимой причины.

   Для завершённых сделок показывается дата закрытия: в архиве важно,
   когда сделка кончилась, а не когда началась. */
export function keyDate(deal) {
  if (deal.stage === 'sold' && deal.soldAt) return { value: deal.soldAt, time: false };

  if (deal.stage === 'lost' && deal.timeline.length) {
    return { value: deal.timeline[deal.timeline.length - 1].at, time: false };
  }

  const due = dueAt(deal);
  if (due === null) return { value: deal.createdAt, time: false };

  // У встречи, тест-драйва и выдачи назначено конкретное время
  const exact =
    deal.stage === 'meeting' || deal.stage === 'td' || Boolean(deal.handoverDate);

  return { value: due, time: exact };
}

/* Статус на карточке намеренно не повторяет название колонки — иначе
   он не сообщал бы ничего нового. Вместо этого показывается то, что
   на текущем этапе действительно важно. */
export function dealStatus(deal) {
  switch (deal.stage) {
    case 'new':
      /* На доске колонка уже называется «Новые заявки», поэтому там
         полезнее источник. В общем списке колонки нет — и источник
         читается как статус, хотя им не является. */
      return { text: 'Новая заявка', tone: 'stage', color: 'var(--stage-new)', short: deal.source };
    case 'meeting':
      return { text: 'Встреча назначена', tone: 'info' };
    case 'td':
      return deal.testDrive?.done
        ? { text: 'Тест-драйв проведён', tone: 'success' }
        : { text: 'Записан на тест-драйв', tone: 'info' };
    case 'process': {
      // Непогашенная задолженность важнее названия этапа
      if (deal.debtDeadline) return { text: 'Отказ банка', tone: 'danger' };
      const sub = SUB_STAGES.find((s) => s.id === deal.subStage);
      return { text: sub?.name ?? 'В работе', tone: 'stage', color: sub?.color };
    }
    case 'sold':
      /* Здесь стоял способ оплаты — «Наличные», «Кредит», «Рассрочка».
         В колонке статуса это читалось как этап работы, хотя работа
         кончилась: по строке невозможно было понять, что автомобиль
         уже у клиента. Сам способ оплаты никуда не делся — он ушёл
         в подсказку, где и место подробности. */
      return {
        text: 'Продана',
        tone: 'sold',
        hint: deal.paymentType ? payName(deal.paymentType) : undefined,
      };
    case 'lost':
      // Причина уходит в подсказку: в колонке статуса нужен сам статус
      return { text: 'Отказ', tone: 'danger', hint: deal.lostReason };
    default:
      return { text: stageName(deal.stage), tone: 'neutral' };
  }
}

/** Инициалы для аватара — по имени и фамилии */
export const initialsOf = (name = '') =>
  name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();

/** Что показать вместо модели, пока автомобиль ещё не выбран */
export const carLabel = (deal) =>
  deal.trim ? `${deal.car} · ${deal.trim}` : `${deal.car} · интерес`;
