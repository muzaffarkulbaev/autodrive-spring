import { useRef, useState } from 'react';
import Popover from './Popover.jsx';

/* Выпадающий список.

   Нативный <select> рисует список сам браузер: белая панель с системным
   синим выделением, которую нельзя ни перекрасить, ни скруглить. Посреди
   тёмного интерфейса это выглядело чужеродно, поэтому список свой.

   Сам список выводится через Popover — то есть порталом в body. Внутри
   модалки с прокруткой обычный абсолютный блок обрезался её границами
   и уходил под футер.

   Опции: [{ value, label, note }] — note показывается справа приглушённо
   (ставка по кредиту, пометка «под заказ» и подобное). */

export default function Select({ value, options, onChange, label, placeholder = 'Выберите' }) {
  const [open, setOpen] = useState(false);
  const fieldRef = useRef(null);

  const current = options.find((o) => o.value === value);

  const pick = (option) => {
    onChange(option.value);
    setOpen(false);
  };

  return (
    <div className="sel">
      {label ? <span className="login-label">{label}</span> : null}

      <button
        type="button"
        ref={fieldRef}
        className={`sel-field${open ? ' open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="sel-current">{current?.label ?? placeholder}</span>
        {current?.note ? <span className="sel-note">{current.note}</span> : null}
        <span className="sel-arrow" aria-hidden="true">▾</span>
      </button>

      <Popover anchorRef={fieldRef} open={open} onClose={() => setOpen(false)} className="sel-pop">
        <div role="listbox">
          {options.map((o) => (
            <button
              type="button"
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              className={`sel-option${o.value === value ? ' active' : ''}`}
              onClick={() => pick(o)}
            >
              <span className="sel-label">{o.label}</span>
              {o.note ? <span className="sel-note">{o.note}</span> : null}
            </button>
          ))}
        </div>
      </Popover>
    </div>
  );
}
