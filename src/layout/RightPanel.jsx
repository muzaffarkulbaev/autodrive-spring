import { useEffect, useRef } from 'react';
import { IconPanelToggle } from '../components/Icon.jsx';

/* Одна панель на все разделы — содержимое приходит извне.
   Наполнение (карточка клиента, таймлайн, действия этапа) — этап 4. */

/* Подсказка пустой панели приходит из оболочки.

   Раньше она была одна на всё приложение и звала выбрать клиента —
   в разделах, где клиентов не выбирают вовсе. На аналитике панель
   занимает пятую часть экрана, по умолчанию пуста и предлагала
   сделать то, чего там сделать нельзя. */
const EMPTY_HINT = 'Выберите клиента — здесь появятся его данные, таймлайн сделки и действия текущего этапа.';

export default function RightPanel({
  title = 'Детали', scrollKey, onCollapse, empty = EMPTY_HINT, children,
}) {
  const ref = useRef(null);

  /* Возвращаем прокрутку наверх при смене клиента. Иначе, пролистав
     панель до истории событий и выбрав другого клиента, менеджер видел
     бы её тоже прокрученной — то есть начинал бы читать с середины. */
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  }, [scrollKey]);

  return (
    <aside className="right-panel" ref={ref} aria-label="Панель деталей">
      <div className="panel-head">
        <button
          className="panel-toggle"
          onClick={onCollapse}
          title="Свернуть панель"
          aria-label="Свернуть панель деталей"
        >
          <IconPanelToggle side="right" />
        </button>
      </div>

      <div className="panel-title">{title}</div>

      {children ?? <p className="panel-empty">{empty}</p>}
    </aside>
  );
}
