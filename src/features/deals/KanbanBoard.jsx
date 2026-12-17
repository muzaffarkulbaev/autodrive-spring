import { useEffect, useMemo, useRef, useState } from 'react';
import DealCard from './DealCard.jsx';
import { STAGES } from '../../data/model.js';
import { dealPriority } from './priority.js';
import { matchesQuery, isOnBoard } from './dealQuery.js';
import useFlip from '../../lib/useFlip.js';

/* Доска. Пять колонок вместо девяти этапов v1: оформление свёрнуто
   в колонку «В процессе», где меняется только подстатус на карточке.

   Архивные сделки сюда не попадают — отказ уходит в архив и не мелькает
   в работе. */

const LEAVE_MS = 300;

export default function KanbanBoard({
  deals, selectedId, recentId, query = '', viewKey = '', onSelect,
}) {
  const boardRef = useRef(null);

  /* Порядок задан сортировкой раздела, здесь только раскладка по
     колонкам — иначе выбранная сортировка на доске не действовала бы. */
  const columns = useMemo(() => {
    const active = deals.filter((d) => isOnBoard(d));
    return STAGES.map((stage) => ({
      ...stage,
      items: active.filter((d) => d.stage === stage.id),
    }));
  }, [deals]);

  /* Сделка, ушедшая в архив, исчезает из данных мгновенно — анимировать
     уже нечего. Поэтому держим её ещё треть секунды на прежнем месте
     и проигрываем исчезновение: иначе карточка просто пропадает, и по
     истечении срока задолженности это выглядит как сбой. */
  const [leaving, setLeaving] = useState([]);
  const prevRef = useRef(null);

  /* Смена фильтра или сортировки — не уход сделки, а другая выборка.
     Проигрывать исчезновение для всех отфильтрованных значит заставлять
     доску таять при каждом щелчке по фильтру. Поэтому при смене условий
     сравнение с прошлым составом пропускается. */
  useEffect(() => {
    prevRef.current = null;
    setLeaving([]);
  }, [viewKey]);

  useEffect(() => {
    const snapshot = columns.flatMap((col) =>
      col.items.map((deal, index) => ({ deal, stage: col.id, index }))
    );
    const prev = prevRef.current;
    prevRef.current = snapshot;

    if (!prev) return undefined;

    const alive = new Set(snapshot.map((x) => x.deal.id));
    const gone = prev.filter((x) => !alive.has(x.deal.id));
    if (gone.length === 0) return undefined;

    setLeaving((cur) => [...cur, ...gone]);
    const ids = new Set(gone.map((x) => x.deal.id));
    const timer = setTimeout(
      () => setLeaving((cur) => cur.filter((x) => !ids.has(x.deal.id))),
      LEAVE_MS
    );
    return () => clearTimeout(timer);
  }, [columns]);

  // Ключ пересчёта позиций: меняется, когда карточки переставились
  const flipKey = useMemo(
    () => columns.map((c) => c.items.map((d) => d.id).join(',')).join('|'),
    [columns]
  );
  useFlip(boardRef, flipKey);

  return (
    <div className="board" ref={boardRef}>
      {columns.map((col) => {
        // Уходящие карточки возвращаются на свои прежние места, а не
        // в конец колонки — иначе перед исчезновением они прыгали вниз
        const rows = [...col.items.map((deal) => ({ deal, leaving: false }))];
        for (const item of leaving.filter((x) => x.stage === col.id)) {
          rows.splice(Math.min(item.index, rows.length), 0, { deal: item.deal, leaving: true });
        }

        return (
          <section className="column" key={col.id} aria-label={col.name}>
            <header className="column-head">
              <span className="column-tag" style={{ '--tag-color': col.color }}>
                {col.name}
              </span>
              <span className="column-count tnum">{col.items.length}</span>
            </header>

            <div className="column-body">
              {rows.map(({ deal, leaving: isLeaving }) => (
                <DealCard
                  key={deal.id}
                  deal={deal}
                  active={deal.id === selectedId}
                  recent={deal.id === recentId}
                  leaving={isLeaving}
                  dimmed={Boolean(query) && !matchesQuery(deal, query)}
                  onSelect={onSelect}
                />
              ))}

              {rows.length === 0 ? <p className="column-empty">Пусто</p> : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}
