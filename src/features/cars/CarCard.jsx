import CarPhoto from '../../components/CarPhoto.jsx';
import { priceFrom } from '../../data/catalog.js';
import { formatPriceShort } from '../deals/dealView.js';

/* Карточка модели в каталоге.

   Фотография — главное на карточке, поэтому занимает верх целиком.
   Подпись сведена к необходимому: название, цена от и число
   комплектаций. Характеристики уходят в панель: на плитке они
   превратились бы в мелкий нечитаемый список. */

export default function CarCard({ car, active, onSelect }) {
  const from = priceFrom(car.model);
  const preorder = car.positions.some((p) => p.preorder);

  return (
    <button
      className={`car-card${active ? ' active' : ''}`}
      onClick={() => onSelect(car.model)}
      aria-pressed={active}
    >
      <CarPhoto photoKey={car.photoKey} model={car.model} className="car-photo" />

      <span className="car-info">
        <span className="car-head">
          <span className="car-name">{car.model}</span>
          {preorder ? <span className="car-tag">под заказ</span> : null}
        </span>

        <span className="car-meta">
          <span className="car-price tnum">от {formatPriceShort(from)}</span>
          <span className="car-trims">
            {car.positions.length} компл. · {car.colors.length} цвета
          </span>
        </span>
      </span>
    </button>
  );
}
