import { PAY_TYPES } from '../../data/model.js';
import { formatPriceFull } from './dealView.js';

/* Калькулятор платежа — перенесён из v1.

   Кредит и лизинг считаются аннуитетом: платёж одинаков каждый месяц,
   проценты внутри него убывают. Рассрочка идёт под ноль процентов, там
   остаток просто делится на срок — общая формула на нулевой ставке
   вырождается в деление, но писать её отдельно понятнее, чем ловить
   деление на ноль внутри общей. */

const TERMS = [12, 24, 36, 48, 60];
const DOWNS = [0, 20, 30, 50];

export function monthlyPayment(price, ratePercent, months, downPercent) {
  const principal = price * (1 - downPercent / 100);
  if (months <= 0) return 0;
  if (!ratePercent) return principal / months;

  const r = ratePercent / 100 / 12;
  return (principal * r) / (1 - (1 + r) ** -months);
}

export default function PaymentCalc({ price, payType, plan, onChange }) {
  const type = PAY_TYPES.find((p) => p.id === payType);
  const monthly = monthlyPayment(price, type?.rate ?? 0, plan.term, plan.down);
  const downSum = price * (plan.down / 100);
  const total = downSum + monthly * plan.term;
  const overpay = total - price;

  return (
    <div className="calc">
      <div className="calc-field">
        <span className="login-label">Первоначальный взнос</span>
        <div className="chip-row">
          {DOWNS.map((d) => (
            <button
              key={d}
              type="button"
              className={`chip${plan.down === d ? ' active' : ''}`}
              onClick={() => onChange({ ...plan, down: d })}
            >
              {d}%
            </button>
          ))}
        </div>
      </div>

      <div className="calc-field">
        <span className="login-label">Срок</span>
        <div className="chip-row">
          {TERMS.map((t) => (
            <button
              key={t}
              type="button"
              className={`chip${plan.term === t ? ' active' : ''}`}
              onClick={() => onChange({ ...plan, term: t })}
            >
              {t} мес
            </button>
          ))}
        </div>
      </div>

      <div className="calc-result">
        <div className="calc-main">
          <span className="calc-label">Ежемесячный платёж</span>
          <span className="calc-value tnum">{formatPriceFull(Math.round(monthly))}</span>
        </div>
        <dl className="details-list">
          <div className="details-row">
            <dt>Взнос</dt>
            <dd className="tnum">{formatPriceFull(Math.round(downSum))}</dd>
          </div>
          <div className="details-row">
            <dt>Ставка</dt>
            <dd>{type?.rate ? `${type.rate}% годовых` : 'без процентов'}</dd>
          </div>
          <div className="details-row">
            <dt>Переплата</dt>
            <dd className="tnum">
              {overpay > 1 ? formatPriceFull(Math.round(overpay)) : '—'}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
