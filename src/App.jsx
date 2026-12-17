import { useEffect, useMemo, useRef, useState } from 'react';

import Sidebar from './layout/Sidebar.jsx';
import Topbar from './layout/Topbar.jsx';
import RightPanel from './layout/RightPanel.jsx';
import ProfileMenu from './layout/ProfileMenu.jsx';
import { FloatBarLeft, FloatBarRight } from './layout/FloatBars.jsx';
import LoginPage from './pages/LoginPage.jsx';
import DealDetails from './panels/DealDetails.jsx';
import CarDetails from './panels/CarDetails.jsx';
import TopModelsDetails from './panels/TopModelsDetails.jsx';
import MetricDetails from './panels/MetricDetails.jsx';
import ManagerDetails from './panels/ManagerDetails.jsx';
import AnalyticsDetails from './panels/AnalyticsDetails.jsx';
import RatingDetails from './panels/RatingDetails.jsx';
import { PAGES } from './pages/index.jsx';

import { flatNav, titleOf, homeFor } from './lib/nav.js';
import { EMPTY_FILTERS } from './features/deals/dealQuery.js';
import { useRouter } from './lib/useRouter.js';
import { usePanels } from './lib/usePanels.js';
import { findUser } from './data/users.js';
import { visibleDeals } from './lib/scope.js';
import { useStore, store } from './store/useStore.js';
import { apiEnabled, summary } from './store/store.js';

/* Что предлагает пустая правая панель в каждом разделе.

   Общий текст про выбор клиента годился, пока панель жила только
   в сделках. На дашборде и в аналитике выбирают не клиента, а
   показатель или срез, и звать там «выбрать клиента» значит
   предлагать несуществующее действие. */
const PANEL_HINTS = {
  deals: 'Выберите клиента — здесь появятся его данные, таймлайн сделки и действия текущего этапа.',
  archive: 'Выберите клиента — здесь появятся его данные и история сделки.',
  leads: 'Выберите заявку — здесь появятся данные клиента и история обращения.',
  cars: 'Выберите автомобиль — здесь появятся комплектации, характеристики и расчёт платежа.',
  dashboard: 'Выберите показатель, модель или запись — здесь появится разбор.',
  analytics: 'Выберите блок, шаг воронки или строку — здесь появятся сделки, из которых сложилась цифра.',
  team: 'Выберите менеджера — здесь появятся его показатели и воронка.',
};

export default function App() {
  const state = useStore();

  useEffect(() => {
    if (apiEnabled && state.session?.token) void store.refresh().catch(() => {});
  }, [state.session?.token]);

  /* Тема ставится атрибутом на корневой элемент — все цвета уже идут
     через переменные, поэтому смена атрибута перекрашивает интерфейс
     целиком, включая графики и модалки */
  const theme = state.ui?.theme ?? 'dark';
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const user = state.session ? findUser(state.session.userId) : null;

  if (!user) return <LoginPage onLogin={(u, password) => store.login(u, password)} />;

  // key перемонтирует оболочку при смене пользователя: у ролей разные
  // разделы, и переиспользовать состояние прошлой сессии незачем
  return <Shell key={user.id} user={user} deals={state.deals} state={state} />;
}

function Shell({ user, deals, state }) {
  const { role } = user;
  const routes = useMemo(() => flatNav(role).map((i) => i.id), [role]);
  const [route, navigate] = useRouter(routes, homeFor(role));
  const { appRef, appClass, collapsed, toggle, startResize, resetWidth } = usePanels();
  const [profileOpen, setProfileOpen] = useState(false);
  // Менеджер видит только своих клиентов — и на доске, и в счётчике.
  // Объявлено до всех, кто этим пользуется: ниже к нему обращаются и
  // выбор в панели, и счётчики меню.
  const mine = useMemo(() => visibleDeals(deals, user), [deals, user]);

  /* Что показывает правая панель.

     Выбор хранится не один на всё приложение, а по разделам. У каждого
     своя память: открыл клиента в сделках, ушёл на дашборд — там своё
     содержимое, вернулся в сделки — снова тот же клиент.

     Раньше дашборд и сделки делили один контекст, но это оказалось
     навязчиво: показатель, открытый на дашборде, не имеет отношения
     к работе со сделкой, а перенос выбора между разделами удивлял
     больше, чем помогал. */
  const [selections, setSelections] = useState({
    dashboard: null,
    deals: null,
    cars: null,
    archive: null,
    team: null,
    leads: null,
    analytics: null,
  });

  const contextOf = (id) => (selections[id] !== undefined ? id : 'deals');
  const context = contextOf(route);
  const selection = selections[context];

  const setSelection = (value) =>
    setSelections((cur) => ({
      ...cur,
      [context]: typeof value === 'function' ? value(cur[context]) : value,
    }));

  /* Роль могла смениться, а в адресе остался раздел прошлой роли —
     возвращаем на домашний, иначе оператор увидел бы пустой экран */
  useEffect(() => {
    if (!routes.includes(route)) navigate(homeFor(role));
  }, [routes, route, navigate, role]);

  /* Метка недавнего действия. Карточку открыли и закрыли, ничего не
     сделав — метка снимается: значит с ней ознакомились. Если действие
     было, метка остаётся, потому что появилось новое изменение. */
  const viewed = useRef({ id: null, acted: false });

  const releaseViewed = () => {
    const { id, acted } = viewed.current;
    if (id && !acted) store.markSeen(id);
    viewed.current = { id: null, acted: false };
  };

  /* Один и тот же выбор дважды — это снятие выбора: панель очищается,
     карточка отжимается. Свёрнутой панель при этом не становится —
     иначе повторный клик прятал бы её целиком, а это другое действие. */
  const sameChoice = (a, b) => {
    if (!a || !b || a.type !== b.type) return false;
    if (a.type === 'deal' || a.type === 'metric' || a.type === 'manager') return a.id === b.id;
    if (a.type === 'car') return a.model === b.model;
    // Топ моделей: повторный клик по карточке закрывает панель, но
    // выбор другой модели внутри неё — не закрывает
    if (a.type === 'top') return (a.model ?? null) === (b.model ?? null);
    /* Разбор аналитики: срез задаётся парой «вид + ключ». Без этой
       строки любые два выбора в разделе считались одинаковыми, и клик
       по другой диаграмме не открывал её, а закрывал панель */
    if (a.type === 'insight') return a.kind === b.kind && a.key === b.key;
    /* Рейтинг: повторный клик по карточке закрывает панель, но переход
       внутри неё — от списка менеджеров к отзывам одного — не закрывает */
    if (a.type === 'rating') return (a.managerId ?? null) === (b.managerId ?? null);
    return true;
  };

  const select = (next) => {
    const target = sameChoice(selection, next) ? null : next;

    if (target?.type !== 'deal' || target.id !== viewed.current.id) releaseViewed();
    if (target?.type === 'deal') viewed.current = { id: target.id, acted: false };

    setSelection(target);
    // Выбирать карточку при свёрнутой панели бессмысленно — раскрываем
    if (target && collapsed.panel) toggle('panel');
  };

  // Уход со страницы или закрытие панели тоже считается просмотром
  useEffect(() => releaseViewed, [route]);

  /* После действия панель очищается.

     Сделка ушла на следующий этап, менеджер с ней закончил — держать
     её открытой значит показывать вчерашний экран. Карточка при этом
     остаётся помеченной как «недавно тронутая», так что найти её легко.

     Исключение — шаги внутри оформления: там менеджер ведёт одну сделку
     через несколько экранов подряд, и закрывать панель на каждом шаге
     значит заставлять открывать её заново. */
  const KEEPS_PANEL = new Set(['fin', 'contract', 'pay', 'prep', 'handover']);

  const applyAction = async (result) => {
    if (!selectedDeal) return;
    viewed.current.acted = true;
    try {
      const updated = await store.performAction(selectedDeal, result);
      const staysOpen = KEEPS_PANEL.has(result.stage) && !updated.archived;
      if (!staysOpen) setSelection(null);
    } catch (error) {
      window.alert(error.message || 'Не удалось выполнить действие');
    }
  };

  /* Сторож просроченных задолженностей. Раз в секунду — этого хватает,
     чтобы карточка уходила в архив вовремя, и не создаёт нагрузки:
     обычно проверять нечего и функция выходит сразу. */
  useEffect(() => {
    if (apiEnabled) {
      const t = setInterval(() => void store.refresh().catch(() => {}), 10_000);
      return () => clearInterval(t);
    }
    // Разовая уборка при входе: проданные вчера уходят в архив
    store.sweepSold();

    const t = setInterval(() => {
      const closed = store.sweepDebt();
      // Если закрылась та сделка, что открыта в панели, — убираем её
      if (closed.length) {
        setSelections((cur) => {
          const next = { ...cur };
          for (const key of Object.keys(next)) {
            if (next[key]?.type === 'deal' && closed.includes(next[key].id)) next[key] = null;
          }
          return next;
        });
      }
    }, 1000);
    return () => clearInterval(t);
  }, []);

  /* Подсветка держится пару секунд после действия: столько нужно, чтобы
     заметить, куда уехала карточка, и не дольше — иначе она превращается
     в постоянный шум */
  const [recentId, setRecentId] = useState(null);

  /* Состояние раздела сделок живёт здесь, а не внутри страницы: режим
     отображения и отбор должны переживать уход в другой раздел.
     Открыл список, сходил в каталог, вернулся — снова список. */
  const [dealsView, setDealsView] = useState({
    mode: 'kanban',
    filters: { ...EMPTY_FILTERS },
    sort: { id: 'urgency', dir: 'asc' },
    query: '',
  });

  /* Состояние раздела «Клиенты» — по той же причине, что у сделок:
     выбранный разрез и отбор должны переживать уход в другой раздел */
  const [archiveView, setArchiveView] = useState({
    view: 'all',
    filters: { ...EMPTY_FILTERS },
    sort: { id: 'date', dir: 'desc' },
    query: '',
  });

  /** Переход в «Клиенты» с готовым отбором — с дашборда */
  const goToClients = (preset) => {
    setArchiveView((cur) => ({ ...cur, ...preset, query: '' }));
    navigate('archive');
  };

  /* Переход с дашборда открывает список с готовым отбором.

     Раньше он вёл на доску и подсвечивал нужные колонки, но подсветка
     гасла через три секунды, а клиентов приходилось искать глазами.
     Список с применённым фильтром показывает ровно тех, ради кого
     перешли, и снимается обычным сбросом фильтра. */
  const goToStage = (stages) => {
    const list = Array.isArray(stages) ? stages : [stages];
    setDealsView((cur) => ({
      ...cur,
      mode: 'list',
      query: '',
      filters: { ...EMPTY_FILTERS, stage: list },
    }));
    navigate('deals');
  };
  useEffect(() => {
    if (!state?.lastAction?.id) return undefined;
    setRecentId(state.lastAction.id);
    const t = setTimeout(() => setRecentId(null), 2000);
    return () => clearTimeout(t);
  }, [state?.lastAction?.at]);

  const selectedDeal =
    selection?.type === 'deal' ? mine.find((d) => d.id === selection.id) ?? null : null;
  const selectedCar = selection?.type === 'car' ? selection.model : null;
  const showTop = selection?.type === 'top';
  const showMetric = selection?.type === 'metric' ? selection.id : null;
  const showManager = selection?.type === 'manager' ? selection.id : null;
  const showInsight = selection?.type === 'insight' ? selection : null;
  const showRating = selection?.type === 'rating' ? selection : null;

  /* Содержимое собирается в одну переменную, а не набором условий прямо
     в разметке. Иначе панель получала массив из пустых значений — он не
     равен null, и подсказка «выберите клиента» не показывалась: панель
     выглядела просто пустой. */
  const panelContent = selectedDeal ? (
    <DealDetails
      key={selectedDeal.id}
      deal={selectedDeal}
      deals={deals}
      myDeals={mine}
      onAction={applyAction}
      /* Оператор передал заявку и дальше в ней ничего не решает:
         панель показывает состояние, но без кнопок этапа */
      /* В архиве действий нет только у завершённых сделок: разрез
         «В процессе» показывает клиентов в работе, и запрещать по ним
         действия было бы странно — это те же сделки */
      readOnly={
        user.role === 'operator'
        || (route === 'archive'
          && (selectedDeal.stage === 'sold' || selectedDeal.stage === 'lost'))
      }
    />
  ) : selectedCar ? (
    <CarDetails key={selectedCar} model={selectedCar} />
  ) : showTop ? (
    <TopModelsDetails
      deals={deals}
      model={selection.model ?? null}
      flash={selection.flash ?? false}
      onPick={(model) => setSelection({ type: 'top', model, flash: false })}
    />
  ) : showMetric ? (
    <MetricDetails
      key={showMetric}
      id={showMetric}
      deals={mine}
      onSelectDeal={(id) => setSelection({ type: 'deal', id })}
      onClients={goToClients}
      onDeals={() => {
        // Все в работе — это и есть список без отбора
        setDealsView((cur) => ({
          ...cur,
          mode: 'list',
          query: '',
          filters: { ...EMPTY_FILTERS },
        }));
        navigate('deals');
      }}
    />
  ) : showManager ? (
    <ManagerDetails key={showManager} id={showManager} deals={deals} />
  ) : showInsight ? (
    <AnalyticsDetails
      key={`${showInsight.kind}-${showInsight.key}`}
      insight={showInsight}
      own={mine}
      salon={deals}
      onSelectDeal={(id) => setSelection({ type: 'deal', id })}
    />
  ) : showRating ? (
    /* Панели приходит весь салон, а не только свои сделки: отбор по
       менеджеру она делает сама, и менеджеру всё равно достанется
       ровно его собственный список — роль проверяется внутри */
    <RatingDetails
      key={showRating.managerId ?? 'salon'}
      user={user}
      managerId={showRating.managerId ?? null}
      deals={deals}
      onPickManager={(id) => setSelection({ type: 'rating', managerId: id })}
      onSelectDeal={(id) => setSelection({ type: 'deal', id })}
    />
  ) : null;

  // Счётчик только у «Сделок»: он говорит, сколько дел в работе.
  // У архива числа нет — оно только растёт и ничего не требует.
  const badges = useMemo(() => ({ deals: summary(mine).active }), [mine]);

  const Page = PAGES[route] ?? PAGES[homeFor(role)];
  const toggleProfile = () => setProfileOpen((v) => !v);
  const closeProfile = () => setProfileOpen(false);

  /* Обычная функция, а не компонент. Компонент, объявленный внутри Shell,
     получал бы новый тип на каждом рендере — React размонтировал бы меню
     и сбрасывал его внутреннее состояние, из-за чего подтверждение сброса
     не доживало бы до второго нажатия. */
  const renderProfile = (anchor) => (
    <ProfileMenu
      user={user}
      anchor={anchor}
      onClose={closeProfile}
      onReset={() => {
        store.reset();
        closeProfile();
      }}
      onLogout={() => store.logout()}
    />
  );

  return (
    <div className={appClass} ref={appRef}>
      <Topbar user={user} pageTitle={titleOf(route)} />

      <div className="body">
        <div className="sidebar-wrap">
          <Sidebar
            role={role}
            route={route}
            onNavigate={navigate}
            onCollapse={() => toggle('sidebar')}
            user={user}
            onProfile={toggleProfile}
            badges={badges}
          />
          {profileOpen && !collapsed.sidebar ? renderProfile('sidebar') : null}
        </div>

        <div
          className="resizer"
          data-target="sidebar"
          role="separator"
          aria-orientation="vertical"
          aria-label="Изменить ширину меню"
          onPointerDown={(e) => startResize('sidebar', e)}
          onDoubleClick={() => resetWidth('sidebar')}
        />

        <main className="main">
          <FloatBarLeft
            role={role}
            route={route}
            onNavigate={navigate}
            onRestore={() => toggle('sidebar')}
            user={user}
            onProfile={toggleProfile}
          />
          <FloatBarRight onRestore={() => toggle('panel')} />
          {profileOpen && collapsed.sidebar ? renderProfile('floating') : null}

          <div className="main-content">
            <div className="workspace-heading">
              <div>
                <h1>{route === 'dashboard' ? 'Рабочий стол' : titleOf(route)}</h1>
                <p>{route === 'dashboard'
                  ? `Добро пожаловать, ${user.name.split(' ')[0]}! Вот ключевая информация по продажам и задачам.`
                  : 'Рабочая информация автосалона'}</p>
              </div>
              <time dateTime={new Date().toISOString().slice(0, 10)}>
                {new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}
              </time>
            </div>
            {/* key на раздел: смена страницы проигрывает появление,
                иначе разделы подменялись мгновенно */}
            <Page
              key={route}
              user={user}
              deals={mine}
              allDeals={deals}
              selection={selection}
              onSelect={select}
              onFlash={goToStage}
              recentId={recentId}
              view={dealsView}
              onView={setDealsView}
              archiveView={archiveView}
              onArchiveView={setArchiveView}
              onClients={goToClients}
            />
          </div>

          <div
            className="resizer"
            data-target="panel"
            role="separator"
            aria-orientation="vertical"
            aria-label="Изменить ширину панели деталей"
            onPointerDown={(e) => startResize('panel', e)}
            onDoubleClick={() => resetWidth('panel')}
          />

          <RightPanel
            title={
              selectedDeal
                ? 'Сделка'
                : selectedCar
                  ? 'Автомобиль'
                  : showTop
                    ? 'Топ моделей'
                    : showMetric
                      ? 'Показатель'
                      : showManager
                        ? 'Менеджер'
                        : showInsight
                          ? 'Разбор'
                          : showRating
                            ? 'Рейтинг'
                            : 'Детали'
            }
            /* Подсказка по разделу: панель предлагает то, что в этом
               разделе действительно можно выбрать */
            empty={PANEL_HINTS[route] ?? PANEL_HINTS.deals}
            scrollKey={
              selectedDeal?.id
              ?? selectedCar
              ?? showMetric
              ?? showManager
              ?? (showInsight ? `${showInsight.kind}-${showInsight.key}` : null)
              ?? (showRating ? `rating-${showRating.managerId ?? 'salon'}` : null)
              ?? (showTop ? 'top' : null)
            }
            onCollapse={() => toggle('panel')}
          >
            {panelContent}
          </RightPanel>
        </main>
      </div>
    </div>
  );
}
