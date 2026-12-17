import { priorityName } from '../data/model.js';

/* Приоритет сделки.

   Раньше это были три деления, как уровень сигнала. Уровень читался,
   но не назывался: чтобы понять, «две палочки» — это средний или
   высокий, приходилось сравнивать карточки между собой.

   Теперь короткая метка словом. Обводка и текст берут цвет уровня,
   заливка остаётся фоновой — залитый цветом ярлык на карточке спорит
   со статусом сделки, который тоже цветной.

   Сокращения латиницей: «HIGH» и «MED» занимают вдвое меньше места,
   чем «высокий» и «средний», а на карточке шириной в пару сантиметров
   это решает. */

const LABEL = { 1: 'LOW', 2: 'MED', 3: 'HIGH' };
const TONE = { 1: 'low', 2: 'med', 3: 'high' };

export default function PriorityBars({ level = 1, hint, className = '' }) {
  const name = priorityName(level).toLowerCase();

  return (
    <span
      className={`priority tone-${TONE[level]} ${className}`}
      title={`Приоритет: ${name}${hint ? ` · ${hint}` : ''}`}
      aria-label={`Приоритет ${name}`}
    >
      {LABEL[level]}
    </span>
  );
}
