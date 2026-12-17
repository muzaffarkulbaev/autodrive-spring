import CarPhoto from '../components/CarPhoto.jsx';
import { topModels } from '../features/dashboard/metrics.js';
import { formatPriceFull } from '../features/deals/dealView.js';
import { findModel } from '../data/catalog.js';

/* Расшифровка круговой диаграммы.

   На самой диаграмме помещаются пять долей — здесь показаны все модели,
   включая те, что в топ не вошли: вопрос «а сколько продали остальных»
   возникает сразу же.

   Снимок сверху принадлежит выбранной модели, а не всегда лидеру.
   Выбрать можно и кликом по сегменту диаграммы, и здесь по названию —
   в том числе среди моделей за пределами пятёрки. */

export default function TopModelsDetails({ deals, model, flash, onPick }) {
  const { top, rest, total } = topModels(deals);

  if (total === 0) {
    return <p className="panel-empty">Продаж пока не было — диаграмму строить не из чего.</p>;
  }

  const current = model ?? top[0]?.model ?? null;
  const car = current ? findModel(current) : null;

  const row = (item, index) => {
    const picked = item.model === current;
    return (
      <button
        /* Мигание проигрывается только когда выбор пришёл снаружи — с
           диаграммы или списка на карточке. Клик по самой строке и так
           виден: палец на ней, подсветка появляется сразу. */
        key={`${item.model}-${picked && flash ? 'flash' : 'plain'}`}
        className={`top-item${picked ? ' picked' : ''}${picked && flash ? ' flashing' : ''}`}
        onClick={() => onPick?.(item.model)}
        title={`Показать ${item.model}`}
      >
        <span className="top-item-head">
          {index !== null ? (
            <span className={`legend-dot tone-${Math.min(index + 1, 5)}`} />
          ) : null}
          <span className="top-item-name">{item.model}</span>
          <span className="top-item-share tnum">{item.share.toFixed(1)}%</span>
        </span>

        <span className="top-bar">
          <span
            className={`top-bar-fill${index !== null ? ` tone-${Math.min(index + 1, 5)}` : ''}`}
            style={{ width: `${Math.max(item.share, 2)}%` }}
          />
        </span>

        <span className="top-item-meta">
          <span>{item.count} шт</span>
          <span className="tnum">{formatPriceFull(item.revenue)}</span>
        </span>
      </button>
    );
  };

  return (
    <div className="top-details">
      <div className="top-summary">
        <span className="top-summary-value tnum">{total}</span>
        <span className="top-summary-label">автомобилей продано</span>
      </div>

      {car ? (
        <div className="top-photo" key={current}>
          <CarPhoto photoKey={car.photoKey} model={car.model} className="deal-car-photo" />
          <span className="top-photo-name">BYD {car.model}</span>
        </div>
      ) : null}

      <div className="panel-title">Пятёрка лидеров</div>
      {top.map((item, i) => row(item, i))}

      {rest.length > 0 ? (
        <>
          <div className="panel-title">Остальные модели</div>
          {rest.map((item) => row(item, null))}
        </>
      ) : null}
    </div>
  );
}
