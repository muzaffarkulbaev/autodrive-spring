import { useEffect, useRef, useState } from 'react';

/* Реальный размер элемента.

   Нужен графикам. Обычный способ — задать SVG фиксированный viewBox и
   растянуть его на всю ширину — портит подписи: масштабируется всё
   содержимое, включая текст, и на широком блоке буквы расползаются, а на
   узком сплющиваются.

   Поэтому размер измеряется, а координаты считаются в пикселях один
   к одному. Тогда текст всегда одного кегля независимо от ширины. */

export default function useMeasure() {
  const ref = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    // Округляем: дробные пиксели вызывают лишние перерисовки
    const apply = (width, height) =>
      setSize((cur) =>
        Math.round(cur.width) === Math.round(width) && Math.round(cur.height) === Math.round(height)
          ? cur
          : { width, height }
      );

    const measure = () => {
      const rect = el.getBoundingClientRect();
      apply(rect.width, rect.height);
    };

    /* ResizeObserver есть не везде: его нет в тестовой среде и в старых
       браузерах. Запасной путь — замер по событию resize. Он не ловит
       изменение ширины при сворачивании боковых панелей, но и не даёт
       приложению упасть. */
    if (typeof ResizeObserver === 'undefined') {
      measure();
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      apply(width, height);
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return [ref, size];
}
