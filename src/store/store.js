import { generateDeals } from '../data/generate.js';
import { USERS } from '../data/users.js';
import { forceBankDecision } from '../features/deals/actions.js';
import { apiEnabled, apiRequest, idempotencyKey, setAccessToken } from '../api/client.js';
import { catalogIndex, catalogSelection, toUiDeal, toUiUserId } from '../api/adapters.js';

/* Хранилище состояния.

   Своё, без библиотек: подписка + снимок, поверх которого работает
   useSyncExternalStore. Состояние целиком уходит в localStorage.

   Версия схемы нужна, чтобы демо не падало после правок модели: если
   сохранённые данные собраны по старой схеме, они отбрасываются и
   генерируются заново, а не ломают интерфейс непонятной ошибкой. */

const KEY = 'autodrive:v2';
const SCHEMA = 8; // добавлен отзыв при отказе — старые снимки отбрасываем

/* Настройки интерфейса. Живут в том же хранилище, что и данные,
   поэтому переживают перезагрузку — свёрнутые секции панели остаются
   свёрнутыми, а не возвращаются к умолчанию при каждом заходе. */
const DEFAULT_UI = {
  /* Тема выбирается вручную и запоминается. Значение по умолчанию —
     тёмная: проект на ней и строился, светлая добавлена как выбор. */
  theme: 'light',
  designVersion: 2,
  /* rowTimeline — показывать ли таймлайн в раскрытой строке списка.
     Хранится там же, где секции панели: это такая же настройка вида,
     и она должна пережить перезагрузку. */
  sections: { timeline: true, client: true, car: true, rowTimeline: true },
};

function initialState() {
  return {
    schema: SCHEMA,
    deals: apiEnabled ? [] : generateDeals(),
    session: null, // { userId } — заполняется на этапе 2
    api: { enabled: apiEnabled, loading: false, error: null },
    ui: { ...DEFAULT_UI, sections: { ...DEFAULT_UI.sections } },
    createdAt: Date.now(),
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { state: initialState(), fresh: true };

    const parsed = JSON.parse(raw);
    if (apiEnabled) {
      const session = parsed?.session?.token ? parsed.session : null;
      return {
        state: { ...initialState(), session },
        fresh: true,
      };
    }
    if (parsed?.schema !== SCHEMA || !Array.isArray(parsed.deals)) {
      return { state: initialState(), fresh: true };
    }

    /* Снимок с прошлого дня пересоздаётся.

       Сделки генерируются от «сейчас»: возраст заявки, дата встречи,
       день продажи — всё отсчитывается назад и вперёд от момента
       генерации. Через сутки этот момент уезжает в прошлое, и демо
       начинает показывать позавчерашнюю жизнь салона: графики за
       текущий месяц пустеют, расписание на сегодня оказывается
       чистым, а воронка стоит без движения.

       Поэтому проверяется не «сколько прошло часов», а календарный
       день: открыл на следующий день — данные заведены заново, под
       эту дату. Наигранное вчера при этом теряется, но демо, которое
       показывает пустую неделю, бесполезно вовсе. Сбросить вручную
       по-прежнему можно из окна профиля. */
    const madeOn = new Date(parsed.createdAt ?? 0);
    const today = new Date();
    const sameDay =
      madeOn.getFullYear() === today.getFullYear()
      && madeOn.getMonth() === today.getMonth()
      && madeOn.getDate() === today.getDate();

    if (!sameDay) {
      const session = parsed.session ?? null;
      return { state: { ...initialState(), session }, fresh: true };
    }
    /* Мягкая миграция: настройки могли появиться позже самих данных.
       Дополняем недостающее умолчаниями, вместо того чтобы сбрасывать
       всё хранилище из-за нового поля. */
    parsed.ui = {
      ...DEFAULT_UI,
      ...parsed.ui,
      // Первый запуск нового оформления открывает светлую тему.
      // После миграции выбор пользователя снова сохраняется как обычно.
      theme: parsed.ui?.designVersion === 2 ? parsed.ui?.theme ?? 'light' : 'light',
      designVersion: 2,
      sections: { ...DEFAULT_UI.sections, ...(parsed.ui?.sections ?? {}) },
    };
    return { state: parsed, fresh: false };
  } catch {
    // Битый JSON или недоступное хранилище — начинаем с чистых демо-данных
    return { state: initialState(), fresh: true };
  }
}

const loaded = load();
let state = loaded.state;
let remoteCatalog = catalogIndex();
setAccessToken(state.session?.token);
const listeners = new Set();

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  // Сохранение отложенное: при быстрых правках подряд пишем один раз
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // Переполненное или запрещённое хранилище не должно ронять приложение —
      // работа продолжается, данные просто не переживут перезагрузку
    }
  }, 150);
}

function set(next) {
  state = typeof next === 'function' ? next(state) : { ...state, ...next };
  save();
  listeners.forEach((fn) => fn());
}

async function fetchAllDeals() {
  const first = await apiRequest('/deals?page=1&pageSize=100&order=desc');
  const pages = Math.ceil(first.total / first.pageSize);
  if (pages <= 1) return first.items;

  const rest = await Promise.all(
    Array.from({ length: pages - 1 }, (_, index) => (
      apiRequest(`/deals?page=${index + 2}&pageSize=100&order=desc`)
    ))
  );
  return [first, ...rest].flatMap((page) => page.items);
}

function replaceRemoteDeal(apiDeal) {
  set((s) => {
    const previous = s.deals.find((deal) => deal.id === apiDeal.id) ?? null;
    const deal = toUiDeal(apiDeal, remoteCatalog, previous);
    const exists = s.deals.some((item) => item.id === deal.id);
    return {
      ...s,
      lastAction: { id: deal.id, at: Date.now() },
      deals: exists
        ? s.deals.map((item) => (item.id === deal.id ? deal : item))
        : [deal, ...s.deals],
      api: { ...s.api, error: null },
    };
  });
}

function commandBody(command) {
  const body = { ...(command.body ?? {}) };
  if (command.name === 'book-test-drive') {
    const selection = catalogSelection(remoteCatalog, body);
    return {
      at: body.at,
      carId: selection.car.id,
      ...(selection.trim ? { trimId: selection.trim.id } : {}),
      ...(selection.vehicle ? { inventoryVehicleId: selection.vehicle.id } : {}),
    };
  }
  if (command.name === 'start-processing') {
    const selection = catalogSelection(remoteCatalog, body);
    return {
      trimId: selection.trim.id,
      colorId: selection.color.id,
      ...(selection.vehicle ? { inventoryVehicleId: selection.vehicle.id } : {}),
      price: String(body.price),
    };
  }
  return body;
}

/* Свежесгенерированные данные записываем сразу, не дожидаясь первого
   действия. Иначе открыть приложение и перезагрузить страницу, ничего не
   тронув, означало бы получить заново сгенерированный набор — и обещание
   «данные переживают перезагрузку» нарушалось бы именно в тот момент,
   когда его проверяют. */
if (loaded.fresh) save();

export const store = {
  getSnapshot: () => state,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  /** Полный сброс к исходным демо-данным.
      Сессия сохраняется: сброс данных — это не выход из системы,
      выкидывать на экран входа после него было бы неожиданно. */
  reset() {
    if (apiEnabled) {
      void store.refresh();
      return;
    }
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* хранилище недоступно — не мешает сбросу в памяти */
    }
    const session = state.session;
    set({ ...initialState(), session });
  },

  /** Точечное изменение сделки */
  updateDeal(id, patch) {
    set((s) => ({
      ...s,
      deals: s.deals.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
  },

  async addDeal(deal) {
    if (apiEnabled) {
      const selection = catalogSelection(remoteCatalog, { car: deal.car });
      if (!selection.car) throw new Error('Автомобиль не найден в каталоге backend');
      let created = await apiRequest('/deals', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey() },
        body: {
          client: { fullName: deal.name, phone: deal.phone },
          source: deal.source,
          interestedCarId: selection.car.id,
          pinned: Boolean(deal.pinned),
        },
      });

      if (deal.meeting) {
        created = await apiRequest(`/deals/${created.id}/actions/schedule-meeting`, {
          method: 'POST',
          headers: { 'If-Match': `"${created.version}"` },
          body: { at: deal.meeting },
        });
      }

      replaceRemoteDeal(created);
      return toUiDeal(created, remoteCatalog);
    }
    set((s) => ({ ...s, deals: [deal, ...s.deals] }));
    return deal;
  },

  async performAction(deal, result) {
    if (!apiEnabled) {
      store.applyAction(deal.id, result);
      return { ...deal, ...result.patch };
    }

    const command = result.command;
    if (!command) throw new Error('Для этого действия не настроена команда API');
    const headers = { 'If-Match': `"${deal.version}"` };
    if (command.idempotent) headers['Idempotency-Key'] = idempotencyKey();
    const payload = await apiRequest(`/deals/${deal.id}/actions/${command.name}`, {
      method: 'POST',
      headers,
      body: commandBody(command),
    });
    const apiDeal = payload?.deal ?? payload;
    replaceRemoteDeal(apiDeal);
    return toUiDeal(apiDeal, remoteCatalog, deal);
  },

  async refresh() {
    if (!apiEnabled || !state.session?.token) return;
    set((s) => ({ ...s, api: { ...s.api, loading: true, error: null } }));
    try {
      const [cars, inventory, deals] = await Promise.all([
        apiRequest('/catalog/cars'),
        apiRequest('/catalog/inventory'),
        fetchAllDeals(),
      ]);
      remoteCatalog = catalogIndex(cars, inventory);
      set((s) => ({
        ...s,
        deals: deals.map((deal) => (
          toUiDeal(deal, remoteCatalog, s.deals.find((item) => item.id === deal.id))
        )),
        api: { ...s.api, loading: false, error: null },
      }));
    } catch (error) {
      set((s) => ({ ...s, api: { ...s.api, loading: false, error: error.message } }));
      throw error;
    }
  },

  /* Применить переход воронки: изменения, запись в историю и метка
     недавнего действия — одной операцией. Разводить это по разным
     вызовам нельзя: сделка на секунду оказалась бы на новом этапе без
     следа в таймлайне. */
  applyAction(id, { patch, event, stage }) {
    set((s) => ({
      ...s,
      // Какая карточка только что изменилась — доска подсветит переход
      lastAction: { id, at: Date.now() },
      deals: s.deals.map((d) =>
        d.id === id
          ? {
              ...d,
              ...patch,
              seen: false,
              timeline: [...d.timeline, { at: Date.now(), event, stage }],
            }
          : d
      ),
    }));
  },

  /* Закрывает сделки, у которых истёк срок на погашение задолженности.

     Срок хранится абсолютной меткой времени, а не тиками таймера, —
     поэтому просрочка отрабатывает и после перезагрузки страницы, и если
     вкладка была свёрнута. Вызывается раз в секунду из оболочки. */
  sweepDebt() {
    if (apiEnabled) return [];
    const at = Date.now();
    const expired = state.deals.filter(
      (d) => d.debtDeadline && d.debtDeadline <= at && !d.archived
    );
    if (expired.length === 0) return [];

    const ids = new Set(expired.map((d) => d.id));
    const reason = 'Отказ банка, задолженность не погашена';

    set((s) => ({
      ...s,
      deals: s.deals.map((d) =>
        ids.has(d.id)
          ? {
              ...d,
              stage: 'lost',
              subStage: d.subStage,
              archived: true,
              lostReason: reason,
              debtDeadline: null,
              seen: false,
              timeline: [...d.timeline, { at, event: `Отказ: ${reason}`, stage: 'lost' }],
            }
          : d
      ),
    }));

    return [...ids];
  },

  /* Проданные сделки уходят в архив с концом рабочего дня.

     Карточка остаётся на доске до конца суток намеренно: менеджеру
     нужно видеть сегодняшний результат. На следующий день она уже не
     работа, а история, и место в колонке занимать не должна. */
  sweepSold() {
    if (apiEnabled) return [];
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    const stale = state.deals.filter(
      (d) => d.stage === 'sold' && !d.archived && (d.soldAt ?? 0) < startOfToday
    );
    if (stale.length === 0) return [];

    const ids = new Set(stale.map((d) => d.id));
    set((s) => ({
      ...s,
      deals: s.deals.map((d) => (ids.has(d.id) ? { ...d, archived: true } : d)),
    }));

    return [...ids];
  },

  /** Переключить тему оформления */
  setTheme(theme) {
    set((s) => ({ ...s, ui: { ...s.ui, theme } }));
  },

  /** Свернуть или развернуть секцию правой панели */
  toggleSection(id) {
    set((s) => ({
      ...s,
      ui: { ...s.ui, sections: { ...s.ui.sections, [id]: !s.ui.sections[id] } },
    }));
  },

  /** Карточку посмотрели и закрыли, ничего не сделав — метка снимается */
  markSeen(id) {
    set((s) => ({
      ...s,
      deals: s.deals.map((d) => (d.id === id && !d.seen ? { ...d, seen: true } : d)),
    }));
  },

  /** Вход: сессия переживает перезагрузку, чтобы не логиниться заново */
  async login(user, password = user.password) {
    if (apiEnabled) {
      set((s) => ({ ...s, api: { ...s.api, loading: true, error: null } }));
      try {
        const authenticated = await apiRequest('/auth/login', {
          method: 'POST',
          body: { login: user.login, password },
        });
        setAccessToken(authenticated.accessToken);
        const userId = toUiUserId(authenticated.user.id);
        set({
          session: {
            userId,
            apiUserId: authenticated.user.id,
            token: authenticated.accessToken,
            expiresAt: authenticated.expiresAt,
            at: Date.now(),
          },
        });
        await store.refresh();
        return;
      } catch (error) {
        setAccessToken(null);
        set((s) => ({
          ...s,
          session: null,
          deals: [],
          api: { ...s.api, loading: false, error: error.message },
        }));
        throw error;
      }
    }
    set({ session: { userId: user.id, at: Date.now() } });
  },

  async logout() {
    if (apiEnabled) {
      try {
        await apiRequest('/auth/logout', { method: 'POST' });
      } catch {
        // Локальный выход не должен зависеть от доступности backend.
      }
      setAccessToken(null);
      set({ session: null, deals: [] });
      return;
    }
    set({ session: null });
  },
};

export { apiEnabled };

/* Доступ из консоли браузера — для проверки и отладки:
   __autodrive.state() · __autodrive.reset() · __autodrive.summary() */
if (typeof window !== 'undefined') {
  window.__autodrive = {
    state: () => state,
    deals: () => state.deals,
    users: USERS,
    reset: () => store.reset(),
    logout: () => store.logout(),
    // Быстрая смена пользователя — для отладки и автопроверки
    loginAs: (userId) => set({ session: { userId, at: Date.now() } }),
    sweepDebt: () => store.sweepDebt(),
    sweepSold: () => store.sweepSold(),
    // Подмена решения банка — для проверки обеих веток
    forceBank: (v) => forceBankDecision(v),
    summary: () => summary(state.deals),
  };
}

/** Сводка по данным — используется и в отладке, и в интерфейсе */
export function summary(deals) {
  const active = deals.filter((d) => !d.archived);
  const count = (fn) => active.filter(fn).length;
  return {
    total: deals.length,
    active: active.length,
    archived: deals.length - active.length,
    new: count((d) => d.stage === 'new'),
    meeting: count((d) => d.stage === 'meeting'),
    td: count((d) => d.stage === 'td'),
    process: count((d) => d.stage === 'process'),
    sold: count((d) => d.stage === 'sold'),
    lost: deals.filter((d) => d.stage === 'lost').length,
  };
}
