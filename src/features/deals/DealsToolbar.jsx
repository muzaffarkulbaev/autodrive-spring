import { IconDeals, IconPlus, IconList, IconCalendar } from '../../components/Icon.jsx';
import { FilterButton, SortButton, SearchBox } from './DealsFilters.jsx';

/* Тулбар раздела.

   Кнопки никогда не переносятся на вторую строку. Когда центру не хватает
   ширины — например, обе панели растянуты — подписи убираются, а иконки
   остаются, и весь ряд держится на одной линии. Порядок сжатия задан в
   deals.css контейнерными запросами: сначала счётчик сокращается до
   числа, затем теряют подписи действия слева, потом «Добавить», и в
   последнюю очередь переключатель режимов — он нужен дольше всех.

   Режимы «Список» и «Календарь» появятся на этапах 6 и 7, фильтр,
   сортировка и поиск — на этапе 8. Показаны заранее неактивными, чтобы
   структура раздела была видна целиком. */

const MODES = [
  { id: 'list', name: 'Список', Icon: IconList, stage: null },
  { id: 'kanban', name: 'Канбан', Icon: IconDeals, stage: null },
  { id: 'calendar', name: 'Календарь', Icon: IconCalendar, stage: null },
];

export default function DealsToolbar({
  mode = 'kanban', total, shown, onAdd, onMode,
  filters, onFilters, sort, onSort, query, onQuery, matches,
}) {
  // Сколько сделок осталось после фильтров — иначе непонятно, почему
  // на доске вдруг стало пусто
  const filtered = shown !== total;

  return (
    <div className="toolbar">
      <div className="toolbar-group">
        <FilterButton filters={filters} onChange={onFilters} />
        {/* В календаре порядок задаёт время, а не выбранное поле —
            сортировать там нечего */}
        {mode !== 'calendar' ? <SortButton sort={sort} onChange={onSort} /> : null}
        <SearchBox value={query} onChange={onQuery} matches={matches} />
      </div>

      <div className="toolbar-group right">
        <span className={`toolbar-count tnum${filtered ? ' filtered' : ''}`}>
          {filtered ? `${shown} из ${total}` : total}
          <span className="btn-label"> в работе</span>
        </span>

        <div className="segmented" role="tablist" aria-label="Режим отображения">
          {MODES.map(({ id, name, Icon, stage }) => (
            <button
              key={id}
              role="tab"
              aria-selected={mode === id}
              aria-label={name}
              className={`segment${mode === id ? ' active' : ''}`}
              onClick={() => stage === null && onMode(id)}
              disabled={stage !== null}
              title={stage ? `${name} — появится на этапе ${stage}` : name}
            >
              <Icon width={13} height={13} />
              <span className="btn-label">{name}</span>
            </button>
          ))}
        </div>

        <button
          className="btn-accent sm has-icon"
          onClick={onAdd}
          title="Добавить клиента"
          aria-label="Добавить"
        >
          <IconPlus width={13} height={13} />
          <span className="btn-label">Добавить</span>
        </button>
      </div>
    </div>
  );
}
