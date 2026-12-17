import { useMemo, useState } from 'react';
import Select from '../../components/Select.jsx';
import PriorityBars from '../../components/PriorityBars.jsx';
import { SOURCES } from '../../data/model.js';
import { CATALOG } from '../../data/catalog.js';
import { userName } from '../../data/users.js';
import { managerQueue, nextManager, formatScore, LOAD_TOLERANCE } from '../deals/rating.js';
import Stars from '../../components/Stars.jsx';
import { createDeal } from '../deals/actions.js';
import { dealPriority } from '../deals/priority.js';
import { formatDate, initialsOf, dealStatus, initialsOf as initials } from '../deals/dealView.js';
import { store } from '../../store/useStore.js';
import { withCount, DEALS } from '../../lib/plural.js';

/* Рабочее место оператора колл-центра.

   Оператор не ведёт сделки — он принимает звонок, записывает клиента и
   передаёт его менеджеру. Поэтому здесь нет ни доски, ни воронки:
   форма приёма и список собственных обращений.

   Менеджер выбирается автоматически, и оператор на этот выбор не
   влияет: ручной выбор быстро превращается в «звоните Диме, он
   хороший», а по каким соображениям оператор кого-то предпочитает,
   салону неизвестно.

   Правило выбора — рейтинг, а не загрузка. Клиент, которого только
   что приняли по телефону, ещё ничей, и отдать его лучшему менеджеру
   салона дешевле всего для сделки. Загрузка при этом не забыта: она
   ограничивает отрыв, иначе лучший набрал бы вдвое больше остальных
   и перестал успевать. Само правило живёт в rating.js, здесь его
   только показывают. */

export default function LeadsPage({ user, deals, allDeals, selection, onSelect }) {
  const [form, setForm] = useState({ name: '', phone: '+998 ', source: 'Колл-центр', car: CATALOG[0].model });
  const [touched, setTouched] = useState(false);
  const [justCreated, setJustCreated] = useState(null);

  const mine = useMemo(
    () => deals.filter((d) => d.createdBy === user.id).sort((a, b) => b.createdAt - a.createdAt),
    [deals, user.id]
  );

  /* Очередь строится той же функцией, что и автоназначение. Иначе
     подсказка «уйдёт такому-то» расходится с тем, кому заявка уходит
     на самом деле: достаточно разной трактовки завершённых сделок. */
  const queue = useMemo(() => managerQueue(allDeals ?? []), [allDeals]);
  const next = useMemo(() => nextManager(allDeals ?? []), [allDeals]);

  // Самый свободный задаёт предел отрыва — по нему видно, кого очередь
  // пропускает из-за перегруза, а кого из-за рейтинга
  const freest = Math.min(...queue.map((m) => m.load));

  const nameOk = form.name.trim().split(/\s+/).length >= 2;
  const phoneOk = form.phone.replace(/\D/g, '').length >= 12;
  const valid = nameOk && phoneOk;

  const submit = async () => {
    setTouched(true);
    if (!valid) return;

    /* Заявка сразу закрепляется за менеджером: оператор передаёт её и
       больше к ней не возвращается */
    const deal = createDeal(
      { name: form.name.trim(), phone: form.phone.trim(), source: form.source, car: form.car, pinned: false },
      user
    );
    deal.manager = next.id;
    deal.timeline = [{ at: deal.createdAt, event: `Заявка принята оператором · передана ${next.name}`, stage: 'new' }];

    try {
      const saved = await store.addDeal(deal);
      setForm({ name: '', phone: '+998 ', source: 'Колл-центр', car: CATALOG[0].model });
      setTouched(false);
      setJustCreated({ name: saved.name, manager: next.name });
      setTimeout(() => setJustCreated(null), 4000);
      onSelect({ type: 'deal', id: saved.id });
    } catch (error) {
      window.alert(error.message || 'Не удалось создать заявку');
    }
  };

  const selectedId = selection?.type === 'deal' ? selection.id : null;

  return (
    <div className="page page-full operator">
      <div className="op-grid">
        <div className="card op-form">
          <div className="card-head">
            <span className="card-title">Приём звонка</span>
            <span className="card-note">{user.name}</span>
          </div>

          <label className="login-field">
            <span className="login-label">Имя и фамилия</span>
            <input
              className="input"
              value={form.name}
              placeholder="Азиз Рахимов"
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
            {touched && !nameOk ? <span className="field-error">Укажите имя и фамилию</span> : null}
          </label>

          <label className="login-field">
            <span className="login-label">Телефон</span>
            <input
              className="input"
              value={form.phone}
              inputMode="tel"
              placeholder="+998 90 123-45-67"
              onChange={(e) =>
                setForm((f) => ({ ...f, phone: e.target.value.replace(/[^\d+\s()-]/g, '') }))
              }
            />
            {touched && !phoneOk ? <span className="field-error">Не похоже на номер</span> : null}
          </label>

          <Select
            label="Источник"
            value={form.source}
            onChange={(v) => setForm((f) => ({ ...f, source: v }))}
            options={SOURCES.map((s) => ({ value: s, label: s }))}
          />

          <Select
            label="Интересует модель"
            value={form.car}
            onChange={(v) => setForm((f) => ({ ...f, car: v }))}
            options={CATALOG.map((c) => ({ value: c.model, label: c.model }))}
          />

          <div className="op-assign">
            <span className="login-label">Уйдёт менеджеру</span>
            <div className="op-manager">
              <span className="avatar sm">{initials(next.name)}</span>
              <span className="op-manager-name">{next.name}</span>
              {next.count ? (
                <span className="op-manager-score tnum">{formatScore(next.overall)}</span>
              ) : (
                <span className="op-manager-score none">без оценок</span>
              )}
              <span className="op-manager-load">{next.load} в работе</span>
            </div>
            <span className="action-note">
              Назначается автоматически — лучшему по рейтингу из незагруженных
            </span>
          </div>

          <button className="btn-accent sm full" onClick={submit}>
            Передать менеджеру
          </button>

          {justCreated ? (
            <div className="op-done">
              {justCreated.name} → {justCreated.manager}
            </div>
          ) : null}
        </div>

        {/* Зал в порядке очереди: лучший по рейтингу сверху, и именно
            ему уйдёт следующая заявка — если он не оторвался по
            загрузке. Кого очередь пропускает и почему, видно тут же:
            перегруженный помечен, и оператору не приходится гадать,
            почему клиент ушёл не первому в списке. */}
        <div className="card op-load">
          <div className="card-head">
            <span className="card-title">Рейтинг зала</span>
            <span className="card-note">оценки клиентов · в работе</span>
          </div>

          <div className="widget-list scrollable">
            {queue.map((m) => {
              const busy = m.load > freest + LOAD_TOLERANCE;
              return (
                <div
                  className={`load-row${m.id === next.id ? ' next' : ''}${busy ? ' busy' : ''}`}
                  key={m.id}
                >
                  <span className="avatar sm">{m.initials}</span>
                  <span className="widget-name">{m.name}</span>
                  {m.count ? (
                    <>
                      <Stars value={m.overall} size="sm" />
                      <span className="load-score tnum">{formatScore(m.overall)}</span>
                    </>
                  ) : (
                    <span className="load-score none">нет оценок</span>
                  )}
                  <span className="load-count tnum" title="активных сделок">{m.load}</span>
                </div>
              );
            })}
          </div>

          <p className="action-note">
            Заявка уходит лучшему по рейтингу. Если он опережает самого свободного
            больше чем на {withCount(LOAD_TOLERANCE, DEALS)}, очередь переходит
            к следующему.
          </p>
        </div>

        <div className="card op-history">
          <div className="card-head">
            <span className="card-title">
              Мои обращения
              <span className="card-count tnum">{mine.length}</span>
            </span>
            <span className="card-note">за всё время</span>
          </div>

          <div className="widget-list scrollable">
            {mine.length === 0 ? (
              <p className="widget-empty">Обращений пока нет</p>
            ) : (
              mine.map((deal) => {
                const status = dealStatus(deal);
                return (
                  <button
                    key={deal.id}
                    className={`widget-row${deal.id === selectedId ? ' active' : ''}`}
                    onClick={() => onSelect({ type: 'deal', id: deal.id })}
                  >
                    <span className="avatar sm">{initialsOf(deal.name)}</span>
                    <span className="widget-name">{deal.name}</span>
                    <PriorityBars level={dealPriority(deal)} />
                    <span className="op-manager-tag">{userName(deal.manager).split(' ')[0]}</span>
                    <span className="widget-when">{formatDate(deal.createdAt)}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
