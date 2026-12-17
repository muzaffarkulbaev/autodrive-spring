import { useMemo, useState } from 'react';
import CarPhoto from '../components/CarPhoto.jsx';
import { findModel } from '../data/catalog.js';
import { PAY_TYPES, needsCalc } from '../data/model.js';
import Select from '../components/Select.jsx';
import ColorDot from '../components/ColorDot.jsx';
import PaymentCalc from '../features/deals/PaymentCalc.jsx';
import { formatPriceFull } from '../features/deals/dealView.js';

/* Подробности модели в правой панели.

   Отдельного окна здесь нет намеренно: панель в проекте одна и меняет
   содержимое от контекста. Заводить ради каталога модальное окно значило
   бы иметь два разных способа смотреть подробности — в разделе сделок
   панель, в каталоге окно.

   Комплектация выбирается прямо здесь: цена, характеристики и расчёт
   платежа зависят от неё, а разброс между версиями доходит до сорока
   миллионов. */

export default function CarDetails({ model }) {
  const car = useMemo(() => findModel(model), [model]);
  const [trim, setTrim] = useState(car?.positions[0].name);
  const [color, setColor] = useState(car?.colors[0]);
  const [pay, setPay] = useState('credit');
  const [plan, setPlan] = useState({ term: 36, down: 30 });

  if (!car) return null;

  const position = car.positions.find((p) => p.name === trim) ?? car.positions[0];

  return (
    <div className="car-details">
      <CarPhoto photoKey={car.photoKey} model={car.model} className="car-hero" />

      <div className="car-title">
        <h2 className="details-name">BYD {car.model}</h2>
        <span className="car-price-big tnum">{formatPriceFull(position.price)}</span>
      </div>

      <div className="panel-title">Комплектация</div>
      <div className="chip-row">
        {car.positions.map((p) => (
          <button
            key={p.name}
            className={`chip${p.name === trim ? ' active' : ''}`}
            onClick={() => setTrim(p.name)}
          >
            {p.name}
            {p.preorder ? <span className="chip-note">под заказ</span> : null}
          </button>
        ))}
      </div>

      <div className="panel-title">Цвет</div>
      <div className="chip-row">
        {car.colors.map((c) => (
          <ColorDot key={c} color={c} active={c === color} onSelect={setColor} />
        ))}
      </div>

      <div className="panel-title">Характеристики</div>
      <dl className="details-list">
        {Object.entries(car.specs).map(([k, v]) => (
          <div className="details-row" key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="panel-title">Габариты</div>
      <dl className="details-list">
        {Object.entries(car.dims).map(([k, v]) => (
          <div className="details-row" key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="panel-title">Расчёт платежа</div>
      <Select
        value={pay}
        onChange={setPay}
        options={PAY_TYPES.map((p) => ({
          value: p.id,
          label: p.name,
          note: p.rate ? `${p.rate}%` : undefined,
        }))}
      />

      {needsCalc(pay) ? (
        <div className="car-calc">
          <PaymentCalc price={position.price} payType={pay} plan={plan} onChange={setPlan} />
        </div>
      ) : (
        <p className="action-note">
          Полная оплата — {formatPriceFull(position.price)} единовременно.
        </p>
      )}
    </div>
  );
}
