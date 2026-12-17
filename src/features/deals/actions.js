import { DELIVERY, SUB_STAGE_IDS, DEBT_DEADLINE_MS, needsCalc } from '../../data/model.js';
import { dealScore, formatScore } from './rating.js';

/* Переходы сделки по воронке.

   Здесь только логика: каждая функция получает сделку и возвращает
   изменения плюс запись для таймлайна. Интерфейс ничего не знает о том,
   как устроен переход, а логику можно проверить без отрисовки.

   Единственный способ сдвинуть сделку — эти функции. Перетаскивания
   карточек нет намеренно: иначе клиента можно было бы утащить из
   «Встречи» сразу в «Продана» в обход договора и оплаты. */

const now = () => Date.now();

/** Заявка → назначена встреча */
export function scheduleMeeting(deal, isoDateTime) {
  return {
    patch: { stage: 'meeting', meeting: isoDateTime },
    event: 'Назначена встреча',
    stage: 'meeting',
    command: { name: 'schedule-meeting', body: { at: isoDateTime } },
  };
}

/** Встреча → записан на тест-драйв. Ответвление: можно и пропустить. */
export function bookTestDrive(deal, { at, car, trim }) {
  return {
    patch: { stage: 'td', testDrive: { at, car, trim: trim ?? null, done: false } },
    event: `Записан на тест-драйв: ${car}${trim ? ` · ${trim}` : ''}`,
    stage: 'td',
    command: { name: 'book-test-drive', body: { at, car, trim } },
  };
}

export function completeTestDrive(deal) {
  return {
    patch: { testDrive: { ...deal.testDrive, done: true } },
    event: 'Тест-драйв проведён',
    stage: 'td',
    command: { name: 'complete-test-drive' },
  };
}

/* Выбор автомобиля и переход к оформлению. Сюда приходят двумя путями —
   со встречи напрямую и после тест-драйва; результат одинаковый. */
export function startProcessing(deal, { car, trim, color, price }) {
  return {
    patch: {
      stage: 'process',
      subStage: 'fin',
      car,
      trim,
      color,
      price,
      vin: deal.vin ?? generateVin(),
    },
    event: `Выбран автомобиль: ${car} · ${trim}`,
    stage: 'fin',
    command: { name: 'start-processing', body: { car, trim, color, price } },
  };
}

/* Финансирование одобрено. Способ оплаты и одобрение — одно действие
   и одна запись в истории: разбивать их на две означало бы засорять
   таймлайн шагом, который менеджер не воспринимает как отдельный.
   На этапе 5 сюда добавится проверка задолженности с задержкой
   и возможным отказом банка. */
export function approveFinance(deal, { paymentType, paymentName, plan }) {
  return {
    patch: {
      subStage: 'contract',
      paymentType,
      creditChecked: true,
      // Долг погашен либо его не было — срок снимается
      debtDeadline: null,
      finTerm: plan?.term ?? null,
      finDown: plan?.down ?? null,
    },
    event: plan
      ? `Финансирование одобрено · ${paymentName}, ${plan.term} мес, взнос ${plan.down}%`
      : `Финансирование одобрено · ${paymentName}`,
    stage: 'contract',
    command: {
      name: deal.debtDeadline ? 'retry-finance' : 'check-finance',
      idempotent: true,
      body: {
        paymentType,
        ...(plan ? { termMonths: plan.term, downPaymentPercent: plan.down } : {}),
        scenario: 'approved',
      },
    },
  };
}

export function signContract(deal, { agreementNo, signMethod }) {
  return {
    patch: { subStage: 'pay', agreementNo, signMethod },
    event: `Договор ${agreementNo} подписан (${signMethod})`,
    stage: 'pay',
    command: {
      name: 'sign-contract',
      idempotent: true,
      body: {
        method: signMethod === 'Электронная подпись' ? 'fake_e_signature' : 'salon',
        scenario: 'signed',
      },
    },
  };
}

export function confirmPayment(deal) {
  return {
    patch: { subStage: 'prep', paymentStatus: 'paid', delivery: DELIVERY[0].id },
    event: 'Оплата подтверждена',
    stage: 'prep',
    command: { name: 'confirm-payment', idempotent: true, body: { scenario: 'success' } },
  };
}

/* Шаг предпродажной подготовки.

   Последний шаг не переводит сделку на выдачу: машина готова, но время
   с клиентом ещё не согласовано. Этап меняется только когда выдача
   назначена — иначе в колонке «Выдача» копились бы сделки, по которым
   клиенту ещё не звонили. */
export function advanceDelivery(deal) {
  const index = DELIVERY.findIndex((d) => d.id === deal.delivery);
  const next = DELIVERY[index + 1];

  if (!next) {
    return {
      patch: { delivery: 'ready' },
      event: 'Автомобиль готов к выдаче',
      stage: 'prep',
      command: { name: 'advance-delivery' },
    };
  }

  return {
    patch: { delivery: next.id },
    event: `Подготовка: ${next.name.toLowerCase()}`,
    stage: 'prep',
    command: { name: 'advance-delivery' },
  };
}

/** Выдача назначена — вот теперь сделка переходит на этап выдачи */
export function scheduleHandover(deal, isoDateTime) {
  return {
    patch: { subStage: 'handover', handoverDate: isoDateTime },
    event: 'Назначена выдача',
    stage: 'handover',
    command: { name: 'schedule-handover', body: { at: isoDateTime } },
  };
}

/* Выдача состоялась — сделка закрыта успешно.

   В архив она попадает сразу, а не в конце дня: сделка завершена, и
   искать её в общей базе логично уже сейчас. При этом карточка ещё
   сутки остаётся на доске — менеджеру нужно видеть сегодняшний
   результат, и убирать его мгновенно значит стирать ощущение работы. */
/* Выдача — последний шаг сделки, и здесь же собирается отзыв клиента.

   Оценка приходит из окна, которое менеджер разворачивает к клиенту,
   и может не прийти вовсе: отказ оценивать не должен запирать сделку
   на последнем шаге, когда машина уже уехала.

   Балл попадает и в запись истории. Таймлайн — единственное место,
   где видно, что происходило со сделкой по порядку, и отзыв, которого
   в нём нет, выглядел бы взявшимся ниоткуда. */
export function completeHandover(deal, rating = null) {
  const score = rating ? dealScore(rating) : null;

  return {
    patch: {
      stage: 'sold',
      subStage: null,
      archived: true,
      soldAt: now(),
      rating: rating ? { ...rating, at: now() } : null,
    },
    event: score === null
      ? 'Автомобиль выдан клиенту'
      : `Автомобиль выдан · клиент оценил на ${formatScore(score)}`,
    stage: 'sold',
    command: {
      name: 'complete-handover',
      idempotent: true,
      body: rating ? {
        rating: {
          deal: rating.deal,
          manager: rating.manager,
          process: rating.process,
          ...(rating.comment ? { comment: rating.comment } : {}),
        },
      } : {},
    },
  };
}

/* Отказ. Возможен на любом этапе, сразу уводит сделку в архив —
   в канбане колонки «Не продано» нет, чтобы отказы не мелькали в работе.

   Кроме причины из справочника менеджер может записать, что клиент
   сказал своими словами. Справочник отвечает на «почему» одним из
   шести вариантов — этого хватает, чтобы посчитать долю отказов, но
   не хватает, чтобы что-то исправить: «не устроила цена» не говорит,
   на сколько и в сравнении с чем. Текст необязателен: заставлять
   писать объяснение к каждому отказу значит получать пустые строки. */
export function rejectDeal(deal, reason, comment = null) {
  return {
    patch: {
      stage: 'lost',
      archived: true,
      lostReason: reason,
      lostComment: comment?.trim() || null,
    },
    event: `Отказ: ${reason}`,
    stage: 'lost',
    command: { name: 'reject', body: { reason, ...(comment?.trim() ? { comment: comment.trim() } : {}) } },
  };
}

/** Новая заявка, заведённая менеджером вручную */
export function createDeal({ name, phone, source, car, pinned }, user) {
  const at = now();
  return {
    id: `d-${at.toString(36)}`,
    name,
    phone,
    source,
    createdBy: user.id,
    manager: user.id,
    stage: 'new',
    subStage: null,
    pinned,
    archived: false,
    // Только что заведённая карточка помечена как требующая внимания
    seen: false,
    createdAt: at,
    car,
    trim: null,
    color: null,
    price: 0,
    vin: null,
    year: new Date().getFullYear(),
    meeting: null,
    testDrive: null,
    paymentType: null,
    delivery: null,
    debtDeadline: null,
    lostReason: null,
    timeline: [{ at, event: 'Заявка создана вручную', stage: 'new' }],
  };
}

/* Клиент, записанный прямо из календаря.

   Отличается от createDeal тем, что время встречи известно заранее —
   его выбрали кликом по свободному часу, — и сделка сразу встаёт на
   этап «Встреча», минуя «Новую заявку». Это честно отражает то, что
   произошло: заявку не приняли и отложили, а сразу договорились
   о приёме, и в расписании он уже стоит.

   В истории при этом два события, а не одно: сделка была заведена
   и по ней назначена встреча. Схлопывать их в одну запись нельзя —
   таймлайн должен объяснять, откуда взялся этап. */
export function createMeetingDeal({ name, phone, source, car, pinned }, user, isoDateTime) {
  const at = now();

  return {
    id: `d-${at.toString(36)}`,
    name,
    phone,
    source,
    createdBy: user.id,
    manager: user.id,
    stage: 'meeting',
    subStage: null,
    pinned,
    archived: false,
    seen: false,
    createdAt: at,
    car,
    trim: null,
    color: null,
    price: 0,
    vin: null,
    year: new Date().getFullYear(),
    meeting: isoDateTime,
    testDrive: null,
    paymentType: null,
    delivery: null,
    debtDeadline: null,
    lostReason: null,
    timeline: [
      { at, event: 'Клиент записан из календаря', stage: 'new' },
      { at, event: 'Назначена встреча', stage: 'meeting' },
    ],
  };
}

/* ─────────────── Проверка финансирования ───────────────
   Часть бизнес-процесса, скрытая «за кулисами»: менеджер видит кнопку
   и результат, а проверка задолженности и запрос в банк происходят
   сами. */

/* Возможность подменить решение банка — нужна автопроверке, чтобы
   прогонять обе ветки, и удобна для показа демо. */
let forcedDecision = null;
export const forceBankDecision = (value) => {
  forcedDecision = value;
};

/**
 * Одобряет ли банк. При оплате наличными или картой банк не участвует —
 * проверять нечего, поэтому такие сделки проходят всегда.
 */
export function bankApproves(deal, paymentType) {
  if (forcedDecision !== null) return forcedDecision;
  if (!needsCalc(paymentType)) return true;
  // Повторная проверка после погашения долга проходит успешно:
  // клиент за это время рассчитался
  if (deal.debtDeadline) return true;
  return Math.random() > 0.45;
}

/** Банк отказал: у клиента есть срок, чтобы погасить задолженность */
export function rejectFinance(deal, { paymentType, paymentName }) {
  return {
    patch: {
      paymentType,
      creditChecked: false,
      debtDeadline: now() + DEBT_DEADLINE_MS,
    },
    event: `Отказ банка · ${paymentName}: непогашенная задолженность`,
    stage: 'fin',
    command: {
      name: deal.debtDeadline ? 'retry-finance' : 'check-finance',
      idempotent: true,
      body: { paymentType, scenario: 'debt' },
    },
  };
}

/** Срок на погашение истёк — сделка закрывается автоматически */
export function debtExpired(deal) {
  return rejectDeal(deal, 'Отказ банка, задолженность не погашена');
}

function generateVin() {
  const digits = () => Math.floor(Math.random() * 9 + 1);
  return `LC0C${Array.from({ length: 11 }, digits).join('')}`;
}

/** Номер договора — по порядку в пределах года */
export const nextAgreementNo = (deals) => {
  const year = new Date().getFullYear();
  const used = deals.filter((d) => d.agreementNo?.includes(`${year}`)).length;
  return `AD-${year}-${String(used + 1).padStart(4, '0')}`;
};

/** Позиция сделки в общем порядке этапов — для таймлайна */
export function currentStep(deal) {
  if (deal.stage === 'process') return deal.subStage;
  if (deal.stage === 'lost') return deal.subStage ?? 'new';
  return deal.stage;
}

export const isProcessing = (deal) =>
  deal.stage === 'process' && SUB_STAGE_IDS.includes(deal.subStage);
