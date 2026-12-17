import { useState } from 'react';
import { useStore, store } from '../store/useStore.js';
import PriorityBars from '../components/PriorityBars.jsx';
import DealTimeline, { DealHistory } from './DealTimeline.jsx';
import DealActions from './DealActions.jsx';
import { formatDate, formatPriceFull, initialsOf, dealStatus } from '../features/deals/dealView.js';
import { stageName, payName } from '../data/model.js';
import { userName } from '../data/users.js';
import { dealPriority, priorityReason } from '../features/deals/priority.js';
import CarPhoto from '../components/CarPhoto.jsx';
import Stars from '../components/Stars.jsx';
import { RATING_CRITERIA } from '../data/model.js';
import { dealScore, formatScore } from '../features/deals/rating.js';
import { findModel } from '../data/catalog.js';

/* Панель сделки.

   Верх статичен: имя, контакты, автомобиль — эти данные не меняются от
   этапа к этапу, и менеджер всегда видит, с кем работает. Ниже —
   таймлайн и блок действий, которые меняются вместе с этапом. */

/* Складная секция панели.

   Заголовок — кнопка со стрелкой: без неё непонятно, что раздел вообще
   складывается. Состояние секций общее для всех клиентов и хранится
   между сеансами — менеджер настраивает панель под себя один раз. */
function Section({ id, title, open, children }) {
  return (
    <section className="panel-section">
      <button
        className="panel-title section-toggle"
        onClick={() => store.toggleSection(id)}
        aria-expanded={open}
      >
        <span className={`section-chevron${open ? ' open' : ''}`} aria-hidden="true">▾</span>
        {title}
      </button>
      {open ? <div className="section-body">{children}</div> : null}
    </section>
  );
}

function ArchiveSummary({ deal }) {
  const sold = deal.stage === 'sold';
  const lost = deal.stage === 'lost';

  /* Сделка может быть и в работе — так панель выглядит у оператора:
     он видит, что происходит с его заявкой, но не управляет ею */
  if (!sold && !lost) {
    return (
      <div className="archive-summary open">
        <span className="archive-verdict">В работе у менеджера</span>
        <span className="archive-note">{stageName(deal.stage)} · {userName(deal.manager)}</span>
      </div>
    );
  }

  return (
    <div className={`archive-summary${sold ? ' sold' : ' lost'}`}>
      <span className="archive-verdict">{sold ? 'Сделка закрыта продажей' : 'Сделка не состоялась'}</span>
      <span className="archive-note">
        {sold
          ? `Автомобиль выдан ${formatDate(deal.soldAt ?? deal.createdAt)}`
          : deal.lostReason ?? 'Причина не указана'}
      </span>
    </div>
  );
}

/* Отзыв клиента в карточке сделки.

   Оценка живёт в самой сделке, и показывать её только в аналитике
   значило бы прятать: менеджер, открывший закрытую сделку, первым
   делом хочет знать, чем она кончилась для клиента, а не листать
   в другой раздел. Из панели рейтинга сюда ведёт кнопка «Открыть
   сделку» — и приводить её на экран без отзыва было бы странно.

   Блок появляется только у оценённых: строка «оценки нет» на каждой
   второй проданной машине превращается в шум. */
function DealFeedback({ deal }) {
  const score = dealScore(deal.rating);

  return (
    <div className="deal-feedback">
      <div className="deal-feedback-head">
        <span className="deal-feedback-title">Отзыв клиента</span>
        <Stars value={score} size="sm" />
        <span className="deal-feedback-score tnum">{formatScore(score)}</span>
      </div>

      <div className="rating-criteria">
        {RATING_CRITERIA.map((c) => (
          <div className="rating-criterion" key={c.id}>
            <span className="rating-criterion-name">{c.name}</span>
            <Stars value={deal.rating[c.id]} size="sm" />
            <span className="rating-criterion-value tnum">{deal.rating[c.id]}</span>
          </div>
        ))}
      </div>

      {deal.rating.comment ? (
        <blockquote className="rating-comment">{deal.rating.comment}</blockquote>
      ) : (
        <p className="rating-nocomment">Комментарий клиент не оставил.</p>
      )}
    </div>
  );
}

/* Слова клиента при отказе.

   Причина отказа берётся из справочника и стоит в итоге сделки —
   этого хватает для статистики, но не для разбора. Здесь лежит то,
   что клиент сказал на самом деле: именно за этим открывают
   проигранную сделку через полгода.

   Оформлен как отзыв при выдаче и стоит на том же месте. Это одна
   и та же вещь — обратная связь от клиента, — и разводить её по двум
   разным видам блоков значило бы делать вид, что довольный и
   недовольный клиент говорят о разном. */
function DealLostNote({ deal }) {
  return (
    <div className="deal-feedback lost">
      <div className="deal-feedback-head">
        <span className="deal-feedback-title">Отзыв при отказе</span>
      </div>
      <blockquote className="rating-comment">{deal.lostComment}</blockquote>
    </div>
  );
}

export default function DealDetails({ deal, deals, myDeals, onAction, readOnly }) {
  /* История событий состояние не сохраняет и всегда открывается
     свёрнутой: это длинный список, который нужен изредка. */
  const [showHistory, setShowHistory] = useState(false);
  const sections = useStore().ui.sections;
  const status = dealStatus(deal);
  const showPriority = deal.stage !== 'sold' && deal.stage !== 'lost';

  const rows = [
    ['Телефон', deal.phone],
    ['Источник', deal.source],
    ['Менеджер', userName(deal.manager)],
    ['Заявка от', formatDate(deal.createdAt)],
  ];

  const carRows = [
    ['Модель', deal.car],
    ['Комплектация', deal.trim ?? 'не выбрана'],
    ['Цвет', deal.color ?? 'не выбран'],
    ['Стоимость', formatPriceFull(deal.price)],
    ['Оплата', deal.paymentType ? payName(deal.paymentType) : 'не выбрана'],
    ...(deal.vin ? [['VIN', deal.vin]] : []),
    ...(deal.agreementNo ? [['Договор', deal.agreementNo]] : []),
  ];

  return (
    <div className="details">
      <div className="details-head">
        <span className="avatar lg">{initialsOf(deal.name)}</span>
        <div className="details-id">
          <h2 className="details-name">{deal.name}</h2>
          <span className="details-stage">{stageName(deal.stage)}</span>
        </div>
        {showPriority ? (
          <PriorityBars level={dealPriority(deal)} hint={priorityReason(deal)} />
        ) : null}
      </div>

      <div
        key={status.text}
        className={`details-status tone-${status.tone}`}
        style={status.color ? { '--tag-color': status.color } : undefined}
      >
        {status.text}
        {status.hint ? <span className="status-hint">{status.hint}</span> : null}
      </div>

      {/* В архиве действий нет: сделка завершена, менять в ней нечего.
          Вместо блока действий — итог с датой и причиной. */}
      {readOnly ? (
        <ArchiveSummary deal={deal} />
      ) : (
        /* key на этап: при переходе блок действий проигрывает появление
           заново, и смена шага читается как движение вперёд */
        <DealActions
          key={`${deal.stage}-${deal.subStage ?? ''}`}
          deal={deal}
          deals={deals}
          myDeals={myDeals}
          onAction={onAction}
        />
      )}

      {deal.rating ? <DealFeedback deal={deal} /> : null}
      {deal.lostComment ? <DealLostNote deal={deal} /> : null}

      <Section id="timeline" title="Путь сделки" open={sections.timeline}>
        <DealTimeline deal={deal} />

        <button className="link-btn sm" onClick={() => setShowHistory((v) => !v)}>
          {showHistory ? 'Скрыть историю' : `История событий (${deal.timeline.length})`}
        </button>
        {showHistory ? <DealHistory deal={deal} /> : null}
      </Section>

      <Section id="client" title="Клиент" open={sections.client}>
        <dl className="details-list">
          {rows.map(([label, value]) => (
            <div className="details-row" key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section id="car" title="Автомобиль" open={sections.car}>
        {/* Снимок выбранной модели: менеджер часто показывает панель
            клиенту, и по строке «Yuan Up · Design» тот не поймёт, о чём речь */}
        {deal.car ? (
          <CarPhoto
            photoKey={findModel(deal.car)?.photoKey}
            model={deal.car}
            className="deal-car-photo"
          />
        ) : null}

        <dl className="details-list">
          {carRows.map(([label, value]) => (
            <div className="details-row" key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}
