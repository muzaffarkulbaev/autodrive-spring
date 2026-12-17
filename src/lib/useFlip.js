import { useLayoutEffect, useRef } from 'react';

/* Плавное перемещение элементов списка.

   Приём известен как FLIP. Браузер не умеет анимировать переход элемента
   с одного места в списке на другое: он просто перерисовывает всё в новых
   координатах. Поэтому мы запоминаем, где карточки были, сравниваем с тем,
   куда они попали, мгновенно сдвигаем их обратно на старое место и
   отпускаем — разницу доигрывает transform, самое дешёвое, что умеет
   анимировать браузер.

   Работает для всех сразу: и для карточки, которая уехала в другую
   колонку, и для соседей, которые смыкаются на освободившемся месте. */

const DURATION = 320;
const EASING = 'cubic-bezier(0.32, 0.72, 0, 1)';

export default function useFlip(containerRef, key) {
  const prev = useRef(new Map());
  const first = useRef(true);

  useLayoutEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const nodes = root.querySelectorAll('[data-flip-id]');
    const next = new Map();

    nodes.forEach((node) => {
      const id = node.dataset.flipId;
      const rect = node.getBoundingClientRect();
      next.set(id, rect);

      // Первую отрисовку не анимируем: сравнивать не с чем, а иначе
      // при каждом заходе на доску всё разъезжалось бы из ниоткуда
      if (first.current) return;

      const was = prev.current.get(id);
      if (!was) return;

      const dx = was.left - rect.left;
      const dy = was.top - rect.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

      node.style.transition = 'none';
      node.style.transform = `translate(${dx}px, ${dy}px)`;

      // Два кадра: первый применяет сдвиг, второй снимает его уже
      // с анимацией. В один кадр браузер схлопнет оба состояния
      // и никакого движения не будет.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          node.style.transition = `transform ${DURATION}ms ${EASING}`;
          node.style.transform = '';
        });
      });
    });

    prev.current = next;
    first.current = false;
  }, [containerRef, key]);
}
