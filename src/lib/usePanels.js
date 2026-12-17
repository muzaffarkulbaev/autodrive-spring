import { useCallback, useRef, useState } from 'react';

/* Границы взяты из Operate — панели не резайзятся бесконечно.
   dir: в какую сторону растёт панель относительно движения курсора.
   У левой ширина растёт вправо (+1), у правой — влево (-1). */
export const PANELS = {
  sidebar: { cssVar: '--sidebar-w', dir: 1, min: 168, max: 420, def: 200 },
  panel: { cssVar: '--panel-w', dir: -1, min: 280, max: 620, def: 380 },
};

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export function usePanels() {
  const appRef = useRef(null);
  const [collapsed, setCollapsed] = useState({ sidebar: false, panel: false });
  const [resizing, setResizing] = useState(false);

  const toggle = useCallback((key) => {
    setCollapsed((c) => ({ ...c, [key]: !c[key] }));
  }, []);

  const widthOf = useCallback((key) => {
    const el = appRef.current;
    if (!el) return PANELS[key].def;
    const raw = getComputedStyle(el).getPropertyValue(PANELS[key].cssVar);
    return parseFloat(raw) || PANELS[key].def;
  }, []);

  const setWidth = useCallback((key, px) => {
    const p = PANELS[key];
    appRef.current?.style.setProperty(p.cssVar, `${clamp(px, p.min, p.max)}px`);
  }, []);

  /* Перетаскивание ведём через pointer events напрямую на DOM, минуя
     React-состояние: на каждый кадр движения перерисовывать дерево — это
     заметный лаг. Меняем только CSS-переменную. */
  const startResize = useCallback(
    (key, event) => {
      event.preventDefault();
      const startX = event.clientX;
      const startW = widthOf(key);
      const handle = event.currentTarget;

      setResizing(true);
      handle.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const onMove = (e) => setWidth(key, startW + PANELS[key].dir * (e.clientX - startX));

      const onUp = () => {
        setResizing(false);
        handle.classList.remove('dragging');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
      };

      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
    },
    [widthOf, setWidth]
  );

  // Двойной клик по ресайзеру возвращает панель к исходной ширине
  const resetWidth = useCallback((key) => setWidth(key, PANELS[key].def), [setWidth]);

  const appClass = [
    'app',
    collapsed.sidebar && 'sidebar-collapsed',
    collapsed.panel && 'panel-collapsed',
    resizing && 'resizing',
  ]
    .filter(Boolean)
    .join(' ');

  return { appRef, appClass, collapsed, toggle, startResize, resetWidth };
}
