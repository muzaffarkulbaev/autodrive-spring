import { useState } from 'react';
import Modal from '../../components/Modal.jsx';
import { CATALOG, priceFrom } from '../../data/catalog.js';
import CarPhoto from '../../components/CarPhoto.jsx';
import ColorDot from '../../components/ColorDot.jsx';
import { formatPriceFull } from './dealView.js';

/* Выбор автомобиля. Тот же смысл, что в модалке v1, но раскладка
   переделана под Operate: слева модели, справа комплектация и цвет.

   Цена берётся из выбранной комплектации, а не из модели: у Chazor
   разброс между версиями почти сорок миллионов, и подставлять
   «цену от» означало бы соврать в договоре. */

export default function CarPicker({ deal, onPick, onClose }) {
  const [model, setModel] = useState(deal.car ?? CATALOG[0].model);
  const car = CATALOG.find((c) => c.model === model) ?? CATALOG[0];

  const [trim, setTrim] = useState(deal.trim ?? car.positions[0].name);
  const [color, setColor] = useState(deal.color ?? car.colors[0]);

  const position = car.positions.find((p) => p.name === trim) ?? car.positions[0];

  const chooseModel = (next) => {
    const c = CATALOG.find((x) => x.model === next);
    setModel(next);
    // Комплектации и цвета у моделей разные — сбрасываем на первые доступные
    setTrim(c.positions[0].name);
    setColor(c.colors[0]);
  };

  const confirm = () =>
    onPick({ car: car.model, trim: position.name, color, price: position.price });

  return (
    <Modal
      wide
      title="Выбор автомобиля"
      subtitle={deal.name}
      onClose={onClose}
      footer={
        <>
          <span className="modal-price tnum">{formatPriceFull(position.price)}</span>
          <button className="btn-quiet" onClick={onClose}>Отмена</button>
          <button className="btn-accent sm" onClick={confirm}>Подтвердить</button>
        </>
      }
    >
      <div className="picker">
        <div className="picker-models">
          <div className="login-label">Модель</div>
          <div className="model-list">
            {CATALOG.map((c) => (
              <button
                key={c.model}
                className={`model-row${c.model === model ? ' active' : ''}`}
                onClick={() => chooseModel(c.model)}
              >
                <span className="model-name">{c.model}</span>
                <span className="model-price tnum">от {(priceFrom(c.model) / 1e6).toFixed(0)} млн</span>
              </button>
            ))}
          </div>
        </div>

        <div className="picker-config">
          {/* Снимок выбранной модели: менеджер показывает экран клиенту,
              и по одному названию комплектации тот не поймёт, о чём речь */}
          <CarPhoto photoKey={car.photoKey} model={car.model} className="picker-photo" />

          <div className="login-field">
            <span className="login-label">Комплектация</span>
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
          </div>

          <div className="login-field">
            <span className="login-label">Цвет</span>
            <div className="chip-row">
              {car.colors.map((c) => (
                <ColorDot key={c} color={c} active={c === color} onSelect={setColor} />
              ))}
            </div>
          </div>

          <div className="login-field">
            <span className="login-label">Характеристики</span>
            <dl className="details-list">
              {Object.entries(car.specs).map(([k, v]) => (
                <div className="details-row" key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </Modal>
  );
}
