import { useMemo, useState } from 'react';
import Modal from '../../components/Modal.jsx';
import { SOURCES } from '../../data/model.js';
import Select from '../../components/Select.jsx';
import { CATALOG } from '../../data/catalog.js';

/* Создание клиента вручную.

   Нужно, когда клиент позвонил менеджеру напрямую, минуя колл-центр.
   Заявка сразу закрепляется за тем, кто её завёл, — переназначать
   некому и незачем. */

/* Шаг внутри часа. Половина слишком груба для приёма «без четверти»,
   пять минут дают восемь кнопок в ряд — читать их дольше, чем выбрать. */
const QUARTERS = [0, 15, 30, 45];

/* Второй режим — запись из календаря.

   Когда передан `at`, день и час уже выбраны кликом по календарю —
   менять их здесь нечем: если время не подошло, проще закрыть окно
   и ткнуть в другую клетку. А вот минуты выбираются тут: в сетке
   календаря четверть часа — полоса в пятнадцать пикселей, в неё
   надо целиться, и промах ставит приём не на то время. Здесь же
   это четыре подписанные кнопки. */
export default function NewDealModal({ user, onCreate, onClose, at = null }) {
  const [form, setForm] = useState({
    name: '',
    phone: '+998 ',
    source: 'Телефон',
    car: CATALOG[0].model,
    pinned: false,
  });
  const [touched, setTouched] = useState(false);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const put = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  /* В поле телефона пропускаем только то, из чего состоит номер.
     Проверка на отправке уже была, но она сообщает об ошибке постфактум —
     проще не дать ввести лишнее вообще. */
  const setPhone = (e) =>
    setForm((f) => ({ ...f, phone: e.target.value.replace(/[^\d+\s()-]/g, '') }));

  const nameOk = form.name.trim().split(/\s+/).length >= 2;
  const phoneOk = form.phone.replace(/\D/g, '').length >= 12;
  const valid = nameOk && phoneOk;

  const submit = () => {
    setTouched(true);
    if (!valid) return;
    onCreate(
      {
        name: form.name.trim(),
        phone: form.phone.trim(),
        source: form.source,
        car: form.car,
        pinned: form.pinned,
      },
      slotAt
    );
  };

  /* По умолчанию — первая четверть, которая ещё не прошла.

     Час предлагается к записи, пока не кончился весь: в 12:40 можно
     записать на 12:45. Но открывать окно на 12:00 в этом случае
     неправильно — время в шапке было бы прошедшим, а единственная
     живая кнопка стояла бы последней и выглядела бы как ошибка. */
  const [minute, setMinute] = useState(() => {
    if (!at) return 0;
    const free = QUARTERS.find((m) => {
      const d = new Date(at);
      d.setMinutes(m, 0, 0);
      return d.getTime() >= Date.now();
    });
    return free ?? new Date(at).getMinutes();
  });

  const slotAt = useMemo(() => {
    if (!at) return null;
    const d = new Date(at);
    d.setMinutes(minute, 0, 0);
    return d;
  }, [at, minute]);

  const slotText = slotAt
    ? slotAt.toLocaleString('ru', {
        day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
      })
    : null;

  /* Минуты, которые уже прошли, выбрать нельзя: час может идти
     прямо сейчас, и 14:00 в 14:20 — прошедшее время */
  const minuteGone = (m) => {
    if (!at) return false;
    const d = new Date(at);
    d.setMinutes(m, 0, 0);
    return d.getTime() < Date.now();
  };

  return (
    <Modal
      title={at ? 'Запись на приём' : 'Новый клиент'}
      subtitle={at ? `Встреча ${slotText}` : 'Заявка попадёт к вам в работу'}
      onClose={onClose}
      footer={
        <>
          <button className="btn-quiet" onClick={onClose}>Отмена</button>
          <button className="btn-accent sm" onClick={submit} disabled={touched && !valid}>
            {at ? 'Записать на встречу' : 'Создать заявку'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        {/* Время приёма — первое, что видно: именно оно отличает эту
            запись от обычной заявки, и подтверждать её вслепую
            не следует */}
        {at ? (
          <div className="login-field slot-note">
            <span className="login-label">Время приёма</span>
            <strong className="slot-time">{slotText}</strong>

            <div className="slot-minutes">
              {QUARTERS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`chip${minute === m ? ' active' : ''}`}
                  disabled={minuteGone(m)}
                  onClick={() => setMinute(m)}
                >
                  :{String(m).padStart(2, '0')}
                </button>
              ))}
            </div>

            <span className="action-note">
              Клиент сразу встанет на этап «Встреча» и появится в расписании.
            </span>
          </div>
        ) : null}

        <label className="login-field">
          <span className="login-label">Имя и фамилия</span>
          <input
            className="input"
            value={form.name}
            onChange={set('name')}
            placeholder="Азиз Рахимов"
            autoFocus
          />
          {touched && !nameOk ? <span className="field-error">Укажите имя и фамилию</span> : null}
        </label>

        <label className="login-field">
          <span className="login-label">Телефон</span>
          <input
            className="input"
            value={form.phone}
            onChange={setPhone}
            inputMode="tel"
            placeholder="+998 90 123-45-67"
          />
          {touched && !phoneOk ? <span className="field-error">Не похоже на номер</span> : null}
        </label>

        <Select
          label="Источник"
          value={form.source}
          onChange={put('source')}
          options={SOURCES.map((s) => ({ value: s, label: s }))}
        />

        <Select
          label="Интересует модель"
          value={form.car}
          onChange={put('car')}
          options={CATALOG.map((c) => ({ value: c.model, label: c.model }))}
        />

        {/* Приоритет считается автоматически по срочности, вручную
            задаётся только исключение — важный клиент */}
        <div className="login-field">
          <span className="login-label">Приоритет</span>
          <button
            type="button"
            className={`chip${form.pinned ? ' active' : ''}`}
            onClick={() => setForm((f) => ({ ...f, pinned: !f.pinned }))}
          >
            Важный клиент
          </button>
          <span className="action-note">
            Обычный приоритет считается сам — по тому, насколько близок срок следующего шага.
          </span>
        </div>
      </div>
    </Modal>
  );
}
