import { STAGES, SUB_STAGES, SOURCES, TIMELINE } from '../../data/model.js';
import { CATALOG } from '../../data/catalog.js';
import { dealPriority } from './priority.js';
import { currentStep } from './actions.js';
import { keyDate } from './dealView.js';

/* Фильтр, сортировка и поиск — один механизм на все три режима.

   Держать их отдельно для доски, списка и календаря нельзя: менеджер
   отфильтровал клиентов, переключил вид и получил бы снова всех.
   Поэтому состояние живёт на уровне раздела, а режимы только читают
   готовый результат. */

export const EMPTY_FILTERS = {
  stage: [],
  priority: [],
  source: [],
  car: [],
  overdueOnly: false,
  unsoldOnly: false,
};

export const SORTS = [
  { id: 'urgency', name: 'По срочности' },
  { id: 'name', name: 'По имени' },
  { id: 'car', name: 'По автомобилю' },
  { id: 'price', name: 'По сумме' },
  { id: 'stage', name: 'По этапу' },
  { id: 'date', name: 'По дате' },
];

const FUNNEL = TIMELINE.map((s) => s.id);

/** Наборы значений для панели фильтров */
export const filterGroups = () => [
  {
    id: 'stage',
    title: 'Этап',
    options: [
      ...STAGES.map((s) => ({ value: s.id, label: s.name })),
      ...SUB_STAGES.map((s) => ({ value: s.id, label: s.name, nested: true })),
    ],
  },
  {
    /* Те же метки, что на карточках: иначе в фильтре «Высокий»,
       а на карточке HIGH — приходится держать в голове перевод */
    id: 'priority',
    title: 'Приоритет',
    options: [
      { value: 3, label: 'HIGH', tone: 'high' },
      { value: 2, label: 'MED', tone: 'med' },
      { value: 1, label: 'LOW', tone: 'low' },
    ],
  },
  { id: 'source', title: 'Источник', options: SOURCES.map((s) => ({ value: s, label: s })) },
  {
    id: 'car',
    title: 'Автомобиль',
    options: CATALOG.map((c) => ({ value: c.model, label: c.model })),
  },
];

export const countActiveFilters = (filters) =>
  Object.entries(filters).reduce((sum, [key, value]) => {
    if (key === 'overdueOnly' || key === 'unsoldOnly') return sum + (value ? 1 : 0);
    return sum + value.length;
  }, 0);

/* Значения внутри одного фильтра объединяются по ИЛИ, разные фильтры —
   по И. Так работает привычная фасетная фильтрация: «Chazor или Seal 6,
   но обязательно с высоким приоритетом». */
export function applyFilters(deals, filters) {
  return deals.filter((deal) => {
    if (filters.stage.length) {
      const matches =
        filters.stage.includes(deal.stage) ||
        (deal.stage === 'process' && filters.stage.includes(deal.subStage));
      if (!matches) return false;
    }

    if (filters.priority.length && !filters.priority.includes(dealPriority(deal))) return false;
    if (filters.source.length && !filters.source.includes(deal.source)) return false;
    if (filters.car.length && !filters.car.includes(deal.car)) return false;

    if (filters.overdueOnly) {
      const due = keyDate(deal).value;
      if (!due || new Date(due).getTime() > Date.now()) return false;
    }

    /* «Не проданные» — это всё, что не дошло до продажи: и сделки
       в работе, и отказы. Не то же самое, что «отказ»: клиент, который
       второй месяц стоит на согласовании договора, тоже не продан,
       и в разговоре о невыполненном плане он важнее закрытого отказа. */
    if (filters.unsoldOnly && deal.stage === 'sold') return false;

    return true;
  });
}

const sortValue = (deal, column) => {
  switch (column) {
    case 'name': return deal.name.toLowerCase();
    case 'car': return `${deal.car} ${deal.trim ?? ''}`.toLowerCase();
    case 'price': return deal.price ?? 0;
    case 'stage':
      return FUNNEL.indexOf(currentStep(deal)) + (deal.stage === 'td' && deal.testDrive?.done ? 0.5 : 0);
    case 'date': return new Date(keyDate(deal).value).getTime();
    default: return 0;
  }
};

export function applySort(deals, sort) {
  if (!sort || sort.id === 'urgency') {
    return [...deals].sort(
      (a, b) => dealPriority(b) - dealPriority(a) || b.createdAt - a.createdAt
    );
  }

  const factor = sort.dir === 'desc' ? -1 : 1;
  return [...deals].sort((a, b) => {
    const va = sortValue(a, sort.id);
    const vb = sortValue(b, sort.id);
    if (va === vb) return 0;
    return (va > vb ? 1 : -1) * factor;
  });
}

/* Поиск не убирает несовпавших, а подсвечивает совпавших.

   Так менеджер видит найденных прямо в контексте: в своей колонке, на
   своём месте в расписании. Скрывать остальных значило бы разрушать
   картину доски ради одного запроса. */
export function matchesQuery(deal, query) {
  const q = query.trim().toLowerCase();
  if (!q) return false;

  // Телефон ищем по цифрам: «901234» должно находить «+998 90 123-45-67»
  const digits = q.replace(/\D/g, '');
  if (digits.length >= 3 && deal.phone.replace(/\D/g, '').includes(digits)) return true;

  return [deal.name, deal.car, deal.trim, deal.source, deal.vin, deal.agreementNo]
    .filter(Boolean)
    .some((field) => String(field).toLowerCase().includes(q));
}

/* Кто виден в работе.

   Проданная сделка сразу помечается архивной, но карточка остаётся на
   доске до конца суток: менеджеру нужно видеть сегодняшний результат.
   Отказы уходят немедленно — их незачем показывать. */
export function isOnBoard(deal, now = new Date()) {
  if (!deal.archived) return true;
  if (deal.stage !== 'sold') return false;

  const closed = new Date(deal.soldAt ?? 0);
  return (
    closed.getFullYear() === now.getFullYear()
    && closed.getMonth() === now.getMonth()
    && closed.getDate() === now.getDate()
  );
}

export const countMatches = (deals, query) =>
  query.trim() ? deals.filter((d) => matchesQuery(d, query)).length : 0;
