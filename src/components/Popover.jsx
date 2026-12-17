import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/* Всплывающая панель, привязанная к кнопке.

   Рендерится порталом в body, а не рядом с кнопкой. Причина: списки
   живут внутри модалок и боковой панели, у которых есть собственная
   прокрутка. Абсолютно позиционированный элемент обрезается такими
   контейнерами — выпадающий список уезжал под футер модалки и обрывался
   на середине.

   Портал плюс position: fixed убирают обрезку целиком: панель больше не
   принадлежит ни одному прокручиваемому предку. Расплата — координаты
   приходится считать руками и пересчитывать при прокрутке. */

const GAP = 4;
const EDGE = 8; // минимальный отступ от края экрана

/* width: 'anchor' — панель шириной с кнопку (выпадающий список),
   число — фиксированная ширина, выровненная по правому краю кнопки,
   если иначе не помещается на экране. */
export default function Popover({
  anchorRef, open, onClose, className = '', width = 'anchor', children,
}) {
  const popRef = useRef(null);
  const [style, setStyle] = useState(null);

  // useLayoutEffect, а не useEffect: позицию нужно посчитать до отрисовки,
  // иначе панель на кадр мелькает в левом верхнем углу
  useLayoutEffect(() => {
    if (!open) return undefined;

    const place = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;

      const rect = anchor.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - GAP - EDGE;
      const above = rect.top - GAP - EDGE;
      const height = popRef.current?.offsetHeight ?? 0;

      // Разворачиваем вверх, только если снизу действительно тесно,
      // а сверху заметно просторнее
      const flip = height > below && above > below;

      const w = width === 'anchor' ? rect.width : width;
      // Не даём панели вылезти за правый край экрана
      const left = Math.max(EDGE, Math.min(rect.left, window.innerWidth - w - EDGE));

      setStyle({
        position: 'fixed',
        left,
        width: w,
        maxHeight: Math.max(140, flip ? above : below),
        ...(flip ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }),
      });
    };

    place();
    // Панель прикреплена к экрану, а кнопка едет вместе с содержимым —
    // без пересчёта они разъезжаются
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, anchorRef, width]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (popRef.current?.contains(e.target)) return;
      if (anchorRef.current?.contains(e.target)) return;
      onClose();
    };
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;

  return createPortal(
    <div ref={popRef} className={`popover ${className}`} style={style ?? { visibility: 'hidden' }}>
      {children}
    </div>,
    document.body
  );
}
