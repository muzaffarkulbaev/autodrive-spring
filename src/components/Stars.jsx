import { useState } from 'react';
import { IconStar } from './Icon.jsx';
import { STARS } from '../data/model.js';

/* Звёзды.

   Один файл на два случая — показать оценку и поставить её. Разводить
   их по разным компонентам смысла нет: форма звезды, размеры и цвета
   совпадают, а расходиться копии начали бы с первой же правки. */

/* Дробная часть заливается по-настоящему: 4,3 — это четыре звезды
   и ещё треть пятой.

   Раньше заливка шла по целой части, и 4,0 от 4,9 не отличалось ничем.
   Округлять вверх было нельзя — так рисуется пятёрка там, где её нет,
   — а вниз значит терять почти целую звезду. Дробная заливка снимает
   выбор: она показывает ровно ту величину, которая напечатана рядом
   числом, и ни на сотую больше.

   Сделано двумя слоями, а не одной звездой с градиентом: полоса
   заливки идёт поверх всего ряда и не знает, на какую звезду попал
   её край. Поэтому ряд не нужно пересобирать при смене балла и
   не нужно считать, какая звезда сейчас «та самая». */
export default function Stars({ value, size = 'md', className = '' }) {
  const share = Math.max(0, Math.min(1, value / STARS));

  return (
    <span
      className={`stars stars-${size} ${className}`.trim()}
      role="img"
      aria-label={`${value.toFixed(1).replace('.', ',')} из ${STARS}`}
    >
      <span className="stars-row" aria-hidden="true">
        {Array.from({ length: STARS }, (_, i) => (
          <IconStar key={i} className="star" />
        ))}
      </span>

      <span className="stars-fill" style={{ width: `${share * 100}%` }} aria-hidden="true">
        <span className="stars-row">
          {Array.from({ length: STARS }, (_, i) => (
            <IconStar key={i} filled className="star on" />
          ))}
        </span>
      </span>
    </span>
  );
}

/* Шкала, по которой клиент ставит оценку.

   Здесь половин нет и быть не может: клиент кликает по звезде, а
   не тянет ползунок. Дробной становится только средняя по нескольким
   отзывам — её и показывает Stars выше.

   Наведение подсвечивает звёзды до той, над которой курсор, — без
   этого непонятно, что кликом выбирается не одна звезда, а их число.
   Уже выбранное значение при наведении временно перекрывается: иначе
   клиент, передумавший с пяти на три, видел бы пять подсвеченных
   и не понимал, что именно он сейчас поставит. */
export function StarPicker({ value, onChange, label }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;

  return (
    <span
      className="star-picker"
      role="radiogroup"
      aria-label={label}
      onMouseLeave={() => setHover(0)}
    >
      {Array.from({ length: STARS }, (_, i) => {
        const n = i + 1;
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} из ${STARS}`}
            className={`star-btn${n <= shown ? ' on' : ''}`}
            onMouseEnter={() => setHover(n)}
            onFocus={() => setHover(n)}
            onBlur={() => setHover(0)}
            onClick={() => onChange(n)}
          >
            <IconStar filled={n <= shown} />
          </button>
        );
      })}
    </span>
  );
}
