import { useRef, useState } from 'react';
import Popover from '../../components/Popover.jsx';
import { IconFilter, IconSort, IconSearch, IconCheck } from '../../components/Icon.jsx';
import PriorityBars from '../../components/PriorityBars.jsx';
import { SORTS, filterGroups, countActiveFilters, EMPTY_FILTERS } from './dealQuery.js';

/* Фильтр, сортировка и поиск в тулбаре раздела.

   Все три раскрываются поповерами через портал — тулбар живёт внутри
   области с прокруткой, и обычная выпадающая панель обрезалась бы её
   границами. */

export function FilterButton({ filters, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const active = countActiveFilters(filters);

  const toggle = (group, value) => {
    const current = filters[group];
    onChange({
      ...filters,
      [group]: current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value],
    });
  };

  return (
    <>
      <button
        ref={ref}
        className={`btn-quiet has-icon${active ? ' on' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-label="Фильтр"
      >
        <IconFilter width={13} height={13} />
        <span className="btn-label">Фильтр</span>
        {active ? <span className="btn-count tnum">{active}</span> : null}
      </button>

      {/* Панель шире кнопки: подогнанная под неё, она сжимала названия
          этапов в неразборчивый столбик по одному слову в строке */}
      <Popover
        anchorRef={ref}
        open={open}
        onClose={() => setOpen(false)}
        className="filters-pop"
        width={340}
      >
        <div className="filters">
          <div className="filters-head">
            <span className="login-label">Фильтры</span>
            {active ? (
              <button className="link-btn" onClick={() => onChange({ ...EMPTY_FILTERS })}>
                Сбросить
              </button>
            ) : null}
          </div>

          <label className="filter-row wide">
            <input
              type="checkbox"
              checked={filters.overdueOnly}
              onChange={(e) => onChange({ ...filters, overdueOnly: e.target.checked })}
            />
            <span>Только просроченные</span>
          </label>

          {/* Стоит рядом с «просроченными»: оба отвечают на вопрос
              «где недоработано», в отличие от фильтров ниже, которые
              просто сужают выборку по признаку */}
          <label className="filter-row wide">
            <input
              type="checkbox"
              checked={filters.unsoldOnly}
              onChange={(e) => onChange({ ...filters, unsoldOnly: e.target.checked })}
            />
            <span>Не проданные</span>
          </label>

          {filterGroups().map((group) => (
            <div className="filter-group" key={group.id}>
              <span className="filter-title">{group.title}</span>
              <div className="filter-options">
                {group.options.map((option) => {
                  const checked = filters[group.id].includes(option.value);
                  return (
                    <button
                      key={String(option.value)}
                      className={[
                        'chip sm',
                        checked && 'active',
                        option.nested && 'nested',
                        option.tone && `prio prio-${option.tone}`,
                      ].filter(Boolean).join(' ')}
                      onClick={() => toggle(group.id, option.value)}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Popover>
    </>
  );
}

export function SortButton({ sort, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const current = SORTS.find((s) => s.id === sort.id);

  /* Повторный выбор того же поля переворачивает порядок — привычнее,
     чем отдельный переключатель направления. */
  const pick = (id) => {
    if (id === 'urgency') {
      onChange({ id: 'urgency', dir: 'asc' });
    } else if (sort.id === id) {
      onChange({ id, dir: sort.dir === 'asc' ? 'desc' : 'asc' });
    } else {
      onChange({ id, dir: 'asc' });
    }
    setOpen(false);
  };

  return (
    <>
      <button
        ref={ref}
        className={`btn-quiet has-icon${sort.id !== 'urgency' ? ' on' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-label="Сортировка"
      >
        <IconSort width={13} height={13} />
        <span className="btn-label">{current?.name ?? 'Сортировка'}</span>
        {sort.id !== 'urgency' ? (
          <span className="btn-count">{sort.dir === 'asc' ? '↑' : '↓'}</span>
        ) : null}
      </button>

      <Popover
        anchorRef={ref}
        open={open}
        onClose={() => setOpen(false)}
        className="sel-pop"
        width={196}
      >
        <div role="listbox">
          {SORTS.map((s) => (
            <button
              key={s.id}
              className={`sel-option${sort.id === s.id ? ' active' : ''}`}
              onClick={() => pick(s.id)}
            >
              <span className="sel-label">{s.name}</span>
              {sort.id === s.id && s.id !== 'urgency' ? (
                <span className="sel-note">{sort.dir === 'asc' ? '↑' : '↓'}</span>
              ) : null}
              {sort.id === s.id ? <IconCheck width={13} height={13} /> : null}
            </button>
          ))}
        </div>
      </Popover>
    </>
  );
}

export function SearchBox({ value, onChange, matches }) {
  const [open, setOpen] = useState(Boolean(value));

  if (!open && !value) {
    return (
      <button className="btn-quiet has-icon" onClick={() => setOpen(true)} aria-label="Поиск">
        <IconSearch width={13} height={13} />
        <span className="btn-label">Поиск</span>
      </button>
    );
  }

  return (
    <div className="search-box">
      <IconSearch width={13} height={13} />
      <input
        autoFocus
        value={value}
        placeholder="Имя, телефон, модель"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          onChange('');
          setOpen(false);
        }}
      />
      {value ? <span className="search-count tnum">{matches}</span> : null}
      <button
        className="search-clear"
        onClick={() => {
          onChange('');
          setOpen(false);
        }}
        aria-label="Очистить поиск"
      >
        ✕
      </button>
    </div>
  );
}
