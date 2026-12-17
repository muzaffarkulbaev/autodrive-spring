import { useEffect, useState } from 'react';

/* Обратный отсчёт до конца срока на погашение задолженности.

   Считается от абсолютной метки, а не тиканьем вниз: если вкладку
   свернуть или перезагрузить страницу, оставшееся время всё равно будет
   верным. Интервал здесь нужен только для перерисовки цифр.

   В демо срок равен одной минуте — в жизни это дни, но ждать их
   в демонстрации никто не станет. */

const format = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

export function useCountdown(deadline) {
  const [left, setLeft] = useState(() => (deadline ? deadline - Date.now() : 0));

  useEffect(() => {
    if (!deadline) return undefined;
    setLeft(deadline - Date.now());
    const t = setInterval(() => setLeft(deadline - Date.now()), 500);
    return () => clearInterval(t);
  }, [deadline]);

  return { left, text: format(left), expired: left <= 0 };
}

/** Компактная плашка для карточки на доске */
export function DebtBadge({ deadline }) {
  const { text } = useCountdown(deadline);
  return (
    <span className="debt-badge tnum" title="Срок на погашение задолженности">
      {text}
    </span>
  );
}

/** Крупный отсчёт для панели */
export default function DebtTimer({ deadline }) {
  const { text, left } = useCountdown(deadline);
  const urgent = left <= 20_000;

  return (
    <div className={`debt-timer${urgent ? ' urgent' : ''}`}>
      <div className="debt-head">
        <span className="debt-title">Отказ банка</span>
        <span className="debt-clock tnum">{text}</span>
      </div>
      <p className="debt-text">
        У клиента непогашенная задолженность. Если он рассчитается и проверка пройдёт
        повторно, оформление продолжится. По истечении срока сделка закроется
        автоматически.
      </p>
    </div>
  );
}
