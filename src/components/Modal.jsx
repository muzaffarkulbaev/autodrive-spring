import { useCallback, useEffect, useState } from 'react';

/* Модальное окно.

   Закрытие отложено на длительность анимации: React убирает узел из
   дерева мгновенно, поэтому без задержки окно исчезало скачком, хотя
   открывалось плавно. Сначала проигрываем уход, потом сообщаем наружу. */

const CLOSE_MS = 170;

export default function Modal({ title, subtitle, onClose, footer, wide, className = '', children }) {
  const [closing, setClosing] = useState(false);

  const requestClose = useCallback(() => {
    setClosing(true);
    setTimeout(onClose, CLOSE_MS);
  }, [onClose]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && requestClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [requestClose]);

  return (
    <div
      className={`modal-backdrop${closing ? ' closing' : ''}`}
      onPointerDown={(e) => e.target === e.currentTarget && requestClose()}
    >
      <div
        className={`modal${wide ? ' wide' : ''}${closing ? ' closing' : ''}${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="modal-head">
          <div>
            <h2 className="modal-title">{title}</h2>
            {subtitle ? <p className="modal-sub">{subtitle}</p> : null}
          </div>
          <button className="icon-btn" onClick={requestClose} aria-label="Закрыть">✕</button>
        </header>

        <div className="modal-body">{children}</div>

        {footer ? <footer className="modal-foot">{footer}</footer> : null}
      </div>
    </div>
  );
}
