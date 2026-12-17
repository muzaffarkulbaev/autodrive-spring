import { useMemo } from 'react';
import { CATALOG } from '../data/catalog.js';
import CarCard from '../features/cars/CarCard.jsx';
import { SearchBox, FilterButton, SortButton } from '../features/deals/DealsFilters.jsx';
import { STAGES } from '../data/model.js';
import DashboardPage from '../features/dashboard/DashboardPage.jsx';
import LeadsPage from '../features/operator/LeadsPage.jsx';
import TeamPage from '../features/team/TeamPage.jsx';
import AnalyticsPage from '../features/analytics/AnalyticsPage.jsx';
import KanbanBoard from '../features/deals/KanbanBoard.jsx';
import DealsList from '../features/deals/DealsList.jsx';
import CalendarView from '../features/deals/CalendarView.jsx';
import { can } from '../lib/nav.js';
import {
  EMPTY_FILTERS, applyFilters, applySort, countMatches, isOnBoard,
} from '../features/deals/dealQuery.js';
import DealsToolbar from '../features/deals/DealsToolbar.jsx';
import NewDealModal from '../features/deals/NewDealModal.jsx';
import { createDeal, createMeetingDeal } from '../features/deals/actions.js';
import { store } from '../store/useStore.js';
import { useState } from 'react';

/* Заглушки разделов. Каждая называет этап плана, на котором будет
   заменена реальным содержимым.

   Название раздела здесь намеренно не повторяется — оно есть в шапке.
   Освободившееся место наверху займёт тулбар раздела на этапах 3 и 8. */

function Stub({ lead, stage, text, children }) {
  return (
    <div className="page">
      <div className="page-header">
        <p className="page-lead">{lead}</p>
      </div>
      <div className="stub">
        <span className="stub-tag">Этап {stage}</span>
        <p className="stub-text">{text}</p>
      </div>
      {children}
    </div>
  );
}



export function DealsPage({ user, deals, selection, onSelect, recentId, view, onView }) {
  const active = useMemo(() => deals.filter((d) => isOnBoard(d)), [deals]);
  const [adding, setAdding] = useState(false);

  /* Режим, фильтры, сортировка и поиск хранятся в оболочке: переключение
     вида не должно сбрасывать отбор, а уход в другой раздел — режим. */
  const { mode, filters, sort, query } = view;
  const patch = (next) => onView((cur) => ({ ...cur, ...next }));
  const setMode = (m) => patch({ mode: m });
  const setFilters = (f) => patch({ filters: typeof f === 'function' ? f(filters) : f });
  const setSort = (v) => patch({ sort: typeof v === 'function' ? v(sort) : v });
  const setQuery = (q) => patch({ query: q });

  const visible = useMemo(
    () => applySort(applyFilters(deals, filters), sort),
    [deals, filters, sort]
  );
  const shown = useMemo(() => visible.filter((d) => isOnBoard(d)).length, [visible]);
  const matches = useMemo(() => countMatches(visible, query), [visible, query]);

  /* Клик по свободному часу календаря запоминает время и открывает
     ту же модалку, что и кнопка «Добавить». Разница только в том,
     что при заполненном slot сделка заводится сразу со встречей. */
  const [slot, setSlot] = useState(null);
  const canBook = can(user.role, 'canBookSlot');

  const closeForm = () => {
    setAdding(false);
    setSlot(null);
  };

  const create = async (form, when) => {
    /* Время приходит из модалки: там выбираются минуты внутри часа,
       на который кликнули в календаре */
    const at = when ?? slot;
    const deal = at
      ? createMeetingDeal(form, user, at.toISOString())
      : createDeal(form, user);
    try {
      const saved = await store.addDeal(deal);
      closeForm();
      // Сразу открываем новую заявку: следующий шаг — назначить встречу
      onSelect({ type: 'deal', id: saved.id });
    } catch (error) {
      window.alert(error.message || 'Не удалось создать сделку');
    }
  };

  return (
    <div className="page page-full">
      <DealsToolbar
        mode={mode}
        onMode={setMode}
        total={active.length}
        shown={shown}
        onAdd={() => setAdding(true)}
        filters={filters}
        onFilters={setFilters}
        sort={sort}
        onSort={setSort}
        query={query}
        onQuery={setQuery}
        matches={matches}
      />

      {mode === 'kanban' ? (
        <KanbanBoard
          deals={visible}
          query={query}
          viewKey={`${JSON.stringify(filters)}|${sort.id}|${sort.dir}`}
          selectedId={selection?.type === 'deal' ? selection.id : null}
          recentId={recentId}
          onSelect={(id) => onSelect({ type: 'deal', id })}
        />
      ) : mode === 'list' ? (
        <DealsList
          deals={visible.filter((d) => isOnBoard(d))}
          query={query}
          sort={sort}
          onSort={setSort}
          selectedId={selection?.type === 'deal' ? selection.id : null}
          onSelect={(id) => onSelect({ type: 'deal', id })}
        />
      ) : (
        <CalendarView
          deals={visible}
          query={query}
          selectedId={selection?.type === 'deal' ? selection.id : null}
          onSelect={(id) => onSelect({ type: 'deal', id })}
          onBook={canBook ? (at) => { setSlot(at); setAdding(true); } : undefined}
        />
      )}

      {adding ? (
        <NewDealModal user={user} at={slot} onCreate={create} onClose={closeForm} />
      ) : null}
    </div>
  );
}

export function CarsPage({ selection, onSelect }) {
  const [query, setQuery] = useState('');

  const cars = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CATALOG;
    return CATALOG.filter(
      (c) =>
        c.model.toLowerCase().includes(q) ||
        c.positions.some((p) => p.name.toLowerCase().includes(q))
    );
  }, [query]);

  const selectedModel = selection?.type === 'car' ? selection.model : null;

  return (
    <div className="page page-full">
      <div className="toolbar">
        <div className="toolbar-group">
          <SearchBox value={query} onChange={setQuery} matches={cars.length} />
        </div>
        <div className="toolbar-group right">
          <span className="toolbar-count tnum">
            {cars.length}
            <span className="btn-label"> моделей</span>
          </span>
        </div>
      </div>

      <div className="cars-grid">
        {cars.map((car) => (
          <CarCard
            key={car.model}
            car={car}
            active={car.model === selectedModel}
            onSelect={(model) => onSelect({ type: 'car', model })}
          />
        ))}
        {cars.length === 0 ? <p className="column-empty">Ничего не найдено</p> : null}
      </div>
    </div>
  );
}

/* Разрезы раздела «Клиенты».

   Раньше их было семь — по типам завершения. Оказалось лишним: тест-драйвы,
   оплаты и договоры и так находятся фильтром, а семь кнопок в ряд читались
   тяжелее, чем сам список. Осталось главное деление — кто в работе,
   а кто уже нет. */
const ARCHIVE_VIEWS = [
  { id: 'all', name: 'Все', match: () => true },
  {
    id: 'active',
    name: 'Активные',
    /* Проданная сделка остаётся здесь до конца рабочего дня, хотя
       архивная запись создана в момент продажи. Менеджеру нужно видеть
       сегодняшний результат среди своей работы, а не искать его
       в архиве — но назавтра это уже история. */
    match: (d) => isOnBoard(d),
  },
  {
    id: 'archived',
    name: 'Архивные',
    // Появляется сразу при продаже и остаётся навсегда
    match: (d) => d.archived,
  },
];

export function ArchivePage({ deals, selection, onSelect, archiveView, onArchiveView }) {
  const { view, filters, sort, query } = archiveView;
  const patch = (next) => onArchiveView((cur) => ({ ...cur, ...next }));
  const setView = (v) => patch({ view: v });
  const setFilters = (f) => patch({ filters: typeof f === 'function' ? f(filters) : f });
  const setSort = (v) => patch({ sort: typeof v === 'function' ? v(sort) : v });
  const setQuery = (q) => patch({ query: q });

  const counts = useMemo(
    () => Object.fromEntries(ARCHIVE_VIEWS.map((v) => [v.id, deals.filter(v.match).length])),
    [deals]
  );

  const rows = useMemo(() => {
    const current = ARCHIVE_VIEWS.find((v) => v.id === view) ?? ARCHIVE_VIEWS[0];
    return applySort(applyFilters(deals.filter(current.match), filters), sort);
  }, [deals, view, filters, sort]);

  const matches = useMemo(() => countMatches(rows, query), [rows, query]);

  return (
    <div className="page page-full">
      <div className="toolbar">
        <div className="toolbar-group">
          <FilterButton filters={filters} onChange={setFilters} />
          <SortButton sort={sort} onChange={setSort} />
          <SearchBox value={query} onChange={setQuery} matches={matches} />
        </div>
        <div className="toolbar-group right">
          <span className="toolbar-count tnum">
            {rows.length}
            <span className="btn-label"> клиентов</span>
          </span>
        </div>
      </div>

      <div className="archive-views">
        {ARCHIVE_VIEWS.map((v) => (
          <button
            key={v.id}
            className={`archive-tab${view === v.id ? ' active' : ''}`}
            onClick={() => setView(v.id)}
          >
            {v.name}
            <span className="archive-tab-count tnum">{counts[v.id]}</span>
          </button>
        ))}
      </div>

      <DealsList
        deals={rows}
        query={query}
        sort={sort}
        onSort={setSort}
        selectedId={selection?.type === 'deal' ? selection.id : null}
        onSelect={(id) => onSelect({ type: 'deal', id })}
      />

      {rows.length === 0 ? <p className="column-empty">Клиентов не найдено</p> : null}
    </div>
  );
}





export const PAGES = {
  dashboard: DashboardPage,
  deals: DealsPage,
  cars: CarsPage,
  archive: ArchivePage,
  leads: LeadsPage,
  team: TeamPage,
  analytics: AnalyticsPage,
};
