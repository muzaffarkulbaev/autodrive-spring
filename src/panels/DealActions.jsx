import { useState } from 'react';
import CarPicker from '../features/deals/CarPicker.jsx';
import DateTimePicker from '../components/DateTimePicker.jsx';
import Select from '../components/Select.jsx';
import PaymentCalc from '../features/deals/PaymentCalc.jsx';
import DebtTimer from '../features/deals/DebtTimer.jsx';
import Modal from '../components/Modal.jsx';
import FeedbackModal from '../features/deals/FeedbackModal.jsx';
import { DELIVERY, PAY_TYPES, LOST_REASONS, payName, needsCalc } from '../data/model.js';
import { CATALOG } from '../data/catalog.js';
import { formatDate } from '../features/deals/dealView.js';
import * as A from '../features/deals/actions.js';
import { findConflict, nextFreeSlot, pastSlot } from '../features/deals/calendarData.js';

/* Меняющаяся часть панели: что менеджер может сделать прямо сейчас.

   Данные клиента выше остаются неизменными на всех этапах — меняется
   только этот блок. Так менеджер не теряет контекст, переходя от шага
   к шагу.

   Каждый этап предлагает ровно те действия, которые на нём осмысленны:
   лишние кнопки заставляли бы гадать, какая из них правильная. */

const toLocalInput = (date) => {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

/* Подсказка о занятом времени. Показывается и текстом, и красной рамкой
   у поля: одного цвета мало, менеджеру нужно знать, кем именно занято. */
const PAST_TEXT = 'Это время уже прошло — назначить приём задним числом нельзя';

/* Одна причина на все поля выбора времени: занято или уже прошло.
   Возвращается готовый текст, чтобы вызывающему не приходилось
   складывать две проверки в каждом из трёх мест. */
function slotProblem(conflict, when) {
  return conflictText(conflict) ?? (pastSlot(when) ? PAST_TEXT : null);
}

function conflictText(conflict) {
  if (!conflict) return null;
  const time = formatDate(conflict.at, true);
  return `Это время занято: ${conflict.deal.name}, ${conflict.label.toLowerCase()} в ${time.split(', ')[1]}`;
}

export default function DealActions({ deal, deals, myDeals = [], onAction }) {
  const [picker, setPicker] = useState(null); // 'process' | 'testdrive'
  const [rejecting, setRejecting] = useState(false);

  const act = (result) => onAction(result);

  const pickerDone = (choice) => {
    act(A.startProcessing(deal, choice));
    setPicker(null);
  };

  if (deal.stage === 'sold') {
    return (
      <div className="actions">
        <div className="action-done">
          Сделка закрыта. Карточка уйдёт в архив в конце рабочего дня.
        </div>
      </div>
    );
  }

  if (deal.stage === 'lost') {
    return (
      <div className="actions">
        <div className="action-done lost">Сделка в архиве. Причина: {deal.lostReason}</div>
      </div>
    );
  }

  return (
    <div className="actions">
      <div className="panel-title">Что делать дальше</div>

      {deal.stage === 'new' ? <NewStage deal={deal} act={act} myDeals={myDeals} /> : null}
      {deal.stage === 'meeting' ? (
        <MeetingStage deal={deal} act={act} openPicker={setPicker} myDeals={myDeals} />
      ) : null}
      {deal.stage === 'td' ? <TestDriveStage deal={deal} act={act} openPicker={setPicker} /> : null}
      {deal.stage === 'process' ? (
        <ProcessStage deal={deal} deals={deals} myDeals={myDeals} act={act} />
      ) : null}

      <button className="btn-danger" onClick={() => setRejecting(true)}>
        Отказ от сделки
      </button>

      {picker ? (
        <CarPicker deal={deal} onClose={() => setPicker(null)} onPick={pickerDone} />
      ) : null}

      {rejecting ? (
        <RejectModal
          deal={deal}
          onClose={() => setRejecting(false)}
          onConfirm={(reason, comment) => {
            act(A.rejectDeal(deal, reason, comment));
            setRejecting(false);
          }}
        />
      ) : null}
    </div>
  );
}

/* ─────────────── Новая заявка ─────────────── */
function NewStage({ deal, act, myDeals }) {
  const [when, setWhen] = useState(() =>
    toLocalInput(nextFreeSlot(myDeals, Date.now() + 24 * 3_600_000, deal.id))
  );
  const conflict = findConflict(myDeals, when, deal.id);

  return (
    <div className="action-block">
      <p className="action-hint">Свяжитесь с клиентом и назначьте встречу в салоне.</p>
      <DateTimePicker
        label="Дата и время встречи"
        value={when}
        onChange={setWhen}
        error={slotProblem(conflict, when)}
      />
      <button
        className="btn-accent sm full"
        disabled={Boolean(slotProblem(conflict, when))}
        onClick={() => act(A.scheduleMeeting(deal, new Date(when).toISOString()))}
      >
        Назначить встречу
      </button>
    </div>
  );
}

/* ─────────────── Встреча ─────────────── */
function MeetingStage({ deal, act, openPicker, myDeals }) {
  /* Тест-драйв прячется за отдельной кнопкой и раскрывается блоком.

     Раньше поля выбора машины и времени висели на экране постоянно и
     соседствовали с кнопкой «Перейти к оформлению» — два равнозначных
     пути, из которых один занимал полэкрана, а второй читался как
     главный. Менеджеры проскакивали тест-драйв просто потому, что не
     замечали его. */
  const [booking, setBooking] = useState(false);
  const [model, setModel] = useState(deal.car ?? CATALOG[0].model);
  const car = CATALOG.find((c) => c.model === model) ?? CATALOG[0];
  const [trim, setTrim] = useState(car.positions[0].name);

  const [when, setWhen] = useState(() => {
    const base = deal.meeting ? new Date(deal.meeting) : new Date(Date.now() + 24 * 3_600_000);
    if (deal.meeting) base.setDate(base.getDate() + 1);
    return toLocalInput(nextFreeSlot(myDeals, base, deal.id));
  });

  const chooseModel = (next) => {
    const c = CATALOG.find((x) => x.model === next) ?? CATALOG[0];
    setModel(next);
    // Комплектации у моделей разные — сбрасываем на первую доступную
    setTrim(c.positions[0].name);
  };

  const tdConflict = findConflict(myDeals, when, deal.id);

  return (
    <div className="action-block">
      <p className="action-hint">Встреча {formatDate(deal.meeting, true)}. Что дальше?</p>

      <div className="action-choice">
        <button
          className={`btn-quiet full${booking ? ' on' : ''}`}
          onClick={() => setBooking((v) => !v)}
        >
          Тест-драйв
        </button>
        <button className="btn-accent sm full" onClick={() => openPicker('process')}>
          Перейти к оформлению
        </button>
      </div>

      {booking ? (
        <div className="action-sub">
          <span className="login-label">Автомобиль для тест-драйва</span>
          <Select
            value={model}
            onChange={chooseModel}
            options={CATALOG.map((c) => ({ value: c.model, label: c.model }))}
          />

          <span className="login-label">Комплектация</span>
          <div className="chip-row">
            {car.positions.map((p) => (
              <button
                key={p.name}
                className={`chip${p.name === trim ? ' active' : ''}`}
                onClick={() => setTrim(p.name)}
              >
                {p.name}
              </button>
            ))}
          </div>

          <DateTimePicker
            label="Дата и время"
            value={when}
            onChange={setWhen}
            error={slotProblem(tdConflict, when)}
          />

          <button
            className="btn-accent sm full"
            disabled={Boolean(slotProblem(tdConflict, when))}
            onClick={() =>
              act(A.bookTestDrive(deal, { at: new Date(when).toISOString(), car: model, trim }))
            }
          >
            Записать на тест-драйв
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ─────────────── Тест-драйв ─────────────── */
function TestDriveStage({ deal, act, openPicker }) {
  if (!deal.testDrive?.done) {
    return (
      <div className="action-block">
        <p className="action-hint">
          Тест-драйв {deal.testDrive?.car} назначен на {formatDate(deal.testDrive?.at, true)}.
        </p>
        <button className="btn-accent sm full" onClick={() => act(A.completeTestDrive(deal))}>
          Отметить проведённым
        </button>
      </div>
    );
  }

  return (
    <div className="action-block">
      <p className="action-hint">
        Тест-драйв проведён. Если клиент готов покупать — переходите к оформлению, иначе
        оформите отказ.
      </p>
      <button className="btn-accent sm full" onClick={() => openPicker('process')}>
        Продолжить покупку
      </button>
    </div>
  );
}

/* ─────────────── Оформление ─────────────── */
function ProcessStage({ deal, deals, myDeals, act }) {
  switch (deal.subStage) {
    case 'fin':
      return <FinanceStep deal={deal} act={act} />;
    case 'contract':
      return <ContractStep deal={deal} deals={deals} act={act} />;
    case 'pay':
      return <PaymentStep deal={deal} act={act} />;
    case 'prep':
      return <PrepStep deal={deal} act={act} myDeals={myDeals} />;
    case 'handover':
      return <HandoverStep deal={deal} act={act} />;
    default:
      return null;
  }
}

function FinanceStep({ deal, act }) {
  const [pay, setPay] = useState(deal.paymentType ?? 'cash');
  const [plan, setPlan] = useState({
    term: deal.finTerm ?? 36,
    down: deal.finDown ?? 30,
  });
  const [checking, setChecking] = useState(false);

  const onDebt = Boolean(deal.debtDeadline);

  /* Проверка идёт с задержкой намеренно: мгновенный ответ читался бы как
     «кнопка ничего не сделала». Полторы-две секунды — достаточно, чтобы
     увидеть, что запрос ушёл. */
  const runCheck = () => {
    setChecking(true);
    setTimeout(() => {
      const approved = A.bankApproves(deal, pay);
      const args = { paymentType: pay, paymentName: payName(pay), plan: needsCalc(pay) ? plan : null };
      act(approved ? A.approveFinance(deal, args) : A.rejectFinance(deal, args));
      setChecking(false);
    }, 1800);
  };

  if (onDebt) {
    return (
      <div className="action-block">
        <DebtTimer deadline={deal.debtDeadline} />
        <button className="btn-accent sm full" onClick={runCheck} disabled={checking}>
          {checking ? <Spinner label="Запрос в банк" /> : 'Проверить повторно'}
        </button>
      </div>
    );
  }

  return (
    <div className="action-block">
      <p className="action-hint">Выберите способ оплаты и проверьте финансирование.</p>

      <Select
        label="Способ оплаты"
        value={pay}
        onChange={setPay}
        options={PAY_TYPES.map((p) => ({
          value: p.id,
          label: p.name,
          note: p.rate ? `${p.rate}%` : undefined,
        }))}
      />

      {/* Калькулятор появляется только для способов с рассрочкой платежа —
          при оплате наличными ему нечего считать */}
      {needsCalc(pay) ? (
        <PaymentCalc price={deal.price} payType={pay} plan={plan} onChange={setPlan} />
      ) : null}

      <button className="btn-accent sm full" onClick={runCheck} disabled={checking}>
        {checking ? <Spinner label="Проверка задолженности" /> : 'Проверить и продолжить'}
      </button>

      <p className="action-note">
        {needsCalc(pay)
          ? 'Задолженность и одобрение банка проверяются автоматически.'
          : 'При оплате наличными или картой банк не участвует.'}
      </p>
    </div>
  );
}

function Spinner({ label }) {
  return (
    <span className="spinner-row">
      <span className="spinner" aria-hidden="true" />
      {label}
    </span>
  );
}

function ContractStep({ deal, deals, act }) {
  const [method, setMethod] = useState('В салоне');
  const agreementNo = deal.agreementNo ?? A.nextAgreementNo(deals);

  return (
    <div className="action-block">
      <p className="action-hint">Договор {agreementNo}. Выберите способ подписания.</p>
      <div className="chip-row">
        {['В салоне', 'Электронная подпись'].map((m) => (
          <button
            key={m}
            className={`chip${m === method ? ' active' : ''}`}
            onClick={() => setMethod(m)}
          >
            {m}
          </button>
        ))}
      </div>
      <button
        className="btn-accent sm full"
        onClick={() => act(A.signContract(deal, { agreementNo, signMethod: method }))}
      >
        Договор подписан
      </button>
    </div>
  );
}

function PaymentStep({ deal, act }) {
  return (
    <div className="action-block">
      <p className="action-hint">
        Договор {deal.agreementNo} подписан. Подтвердите поступление оплаты
        {deal.paymentType ? ` (${deal.paymentType})` : ''}.
      </p>
      <button className="btn-accent sm full" onClick={() => act(A.confirmPayment(deal))}>
        Оплата поступила
      </button>
    </div>
  );
}

function PrepStep({ deal, act, myDeals }) {
  const index = DELIVERY.findIndex((d) => d.id === deal.delivery);
  const ready = deal.delivery === 'ready';

  const [when, setWhen] = useState(() =>
    toLocalInput(nextFreeSlot(myDeals, Date.now() + 48 * 3_600_000, deal.id))
  );
  const conflict = findConflict(myDeals, when, deal.id);

  /* Машина готова, но этап ещё «Подготовка»: пока время с клиентом не
     согласовано, сделке нечего делать в колонке выдачи */
  if (ready) {
    return (
      <div className="action-block">
        <p className="action-hint">
          Автомобиль готов. Согласуйте с клиентом время и назначьте выдачу.
        </p>
        <DateTimePicker
          label="Дата и время выдачи"
          value={when}
          onChange={setWhen}
          error={slotProblem(conflict, when)}
        />
        <button
          className="btn-accent sm full"
          disabled={Boolean(slotProblem(conflict, when))}
          onClick={() => act(A.scheduleHandover(deal, new Date(when).toISOString()))}
        >
          Назначить выдачу
        </button>
      </div>
    );
  }

  return (
    <div className="action-block">
      <p className="action-hint">Предпродажная подготовка автомобиля.</p>
      <ol className="checklist">
        {DELIVERY.map((step, i) => (
          <li className={`check-row${i < index ? ' done' : i === index ? ' current' : ''}`} key={step.id}>
            <span className="check-mark">{i < index ? '✓' : ''}</span>
            <span className="check-name">{step.name}</span>
            {step.days ? <span className="check-days">{step.days} дн</span> : null}
          </li>
        ))}
      </ol>
      <button className="btn-accent sm full" onClick={() => act(A.advanceDelivery(deal))}>
        {index >= DELIVERY.length - 2 ? 'Готов к выдаче' : 'Этап завершён'}
      </button>
    </div>
  );
}

/* Выдача.

   Кнопка не закрывает сделку сразу, а открывает окно отзыва: клиент
   стоит рядом, машина уже его, и другого момента спросить об оценке
   не будет. Отзыв и закрытие сделки — одно действие, поэтому окно
   и завершение не разведены на два шага. */
function HandoverStep({ deal, act }) {
  const [asking, setAsking] = useState(false);

  return (
    <div className="action-block">
      <p className="action-hint">
        Выдача назначена на {formatDate(deal.handoverDate, true)}. Клиент осматривает
        автомобиль и забирает его.
      </p>
      <button className="btn-accent sm full" onClick={() => setAsking(true)}>
        Автомобиль выдан
      </button>
      <p className="action-note">После выдачи клиент оценит сделку — окно откроется само.</p>

      {asking ? (
        <FeedbackModal
          deal={deal}
          onClose={() => setAsking(false)}
          onSkip={() => {
            setAsking(false);
            act(A.completeHandover(deal));
          }}
          onSubmit={(rating) => {
            setAsking(false);
            act(A.completeHandover(deal, rating));
          }}
        />
      ) : null}
    </div>
  );
}

/* ─────────────── Отказ ─────────────── */
function RejectModal({ deal, onClose, onConfirm }) {
  const [reason, setReason] = useState(LOST_REASONS[0]);
  const [comment, setComment] = useState('');

  return (
    <Modal
      title="Отказ от сделки"
      subtitle={deal.name}
      onClose={onClose}
      footer={
        <>
          <button className="btn-quiet" onClick={onClose}>Отмена</button>
          <button className="btn-danger sm" onClick={() => onConfirm(reason, comment)}>
            Подтвердить отказ
          </button>
        </>
      }
    >
      <p className="action-hint">
        Сделка уйдёт в архив и пропадёт из работы. Отменить это действие нельзя.
      </p>
      <Select
        label="Причина"
        value={reason}
        onChange={setReason}
        options={LOST_REASONS.map((r) => ({ value: r, label: r }))}
      />

      {/* Слова клиента, а не ещё одна причина из списка. Шесть
          вариантов справочника годятся, чтобы посчитать долю отказов,
          но не чтобы что-то исправить: «не устроила цена» не говорит,
          на сколько и в сравнении с чем. Поле необязательное —
          обязательное давало бы прочерки. */}
      <label className="login-field">
        <span className="login-label">Отзыв клиента — по желанию</span>
        <textarea
          className="input feedback-comment"
          rows={3}
          maxLength={400}
          value={comment}
          placeholder="Что сказал клиент своими словами"
          onChange={(e) => setComment(e.target.value)}
        />
      </label>
    </Modal>
  );
}
