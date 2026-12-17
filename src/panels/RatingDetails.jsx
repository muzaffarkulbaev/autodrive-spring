import { useState } from 'react';
import Stars from '../components/Stars.jsx';
import { findUser } from '../data/users.js';
import { RATING_CRITERIA } from '../data/model.js';
import {
  ratingOf, managerQueue, feedbackOf, dealScore, formatScore, SCORES, REVIEWS,
} from '../features/deals/rating.js';
import { withCount } from '../lib/plural.js';
import { formatDate, initialsOf } from '../features/deals/dealView.js';

/* Разбор рейтинга в правой панели.

   Панель отвечает на вопрос, который карточка в аналитике задаёт, но
   не раскрывает: из чего сложился балл. Средняя оценка сама по себе
   ничего не подсказывает — «4,2» не говорит, что исправлять. Говорят
   отзывы: кто именно поставил тройку и что написал.

   Уровней два, и они зависят от роли. Менеджер попадает сразу к своим
   клиентам: чужие оценки ему не видны, и промежуточный экран со
   списком коллег был бы для него пустым. Руководитель и админ сначала
   видят зал целиком — кто как отработал, — и уже оттуда проваливаются
   к отзывам конкретного менеджера.

   Отзыв раскрывается прямо в строке, а не уводит на отдельный экран.
   Комментарии короткие, их читают подряд: открывать каждый отдельно
   и возвращаться назад ради двух строк текста — лишняя работа. */

export default function RatingDetails({ user, managerId, deals, onPickManager, onSelectDeal }) {
  /* Менеджер разбирает только собственные оценки, что бы ни лежало
     в выборе: подставить сюда чужой идентификатор можно лишь мимо
     интерфейса, и отвечать на это показом чужих отзывов нельзя */
  const own = user.role === 'manager';
  const target = own ? user.id : managerId;

  if (!target) return <Salon deals={deals} onPickManager={onPickManager} />;

  return (
    <Reviews
      user={user}
      managerId={target}
      deals={deals}
      onBack={own ? null : () => onPickManager(null)}
      onSelectDeal={onSelectDeal}
    />
  );
}

/* ─────────────── Зал целиком ─────────────── */

/* Менеджеры стоят в том же порядке, в каком к ним идут заявки от
   оператора: лучший сверху. Это не декоративная сортировка — так
   руководитель видит очередь ровно такой, какой её видит колл-центр,
   и не гадает, почему клиенты уходят одному и тому же человеку. */
function Salon({ deals, onPickManager }) {
  const salon = ratingOf(deals);
  const rows = managerQueue(deals);

  return (
    <div className="rating-details">
      <div className="metric-top">
        <div className="top-summary">
          <span className="top-summary-value tnum">
            {salon.count ? formatScore(salon.overall) : '—'}
          </span>
          <span className="top-summary-label">средний балл салона</span>
        </div>
      </div>

      <p className="conversion-note">
        {salon.count
          ? `${withCount(salon.count, SCORES)} · ${withCount(salon.comments, REVIEWS)} с комментарием`
          : 'Клиенты оценивают сделку при выдаче автомобиля.'}
      </p>

      <div className="panel-title">Менеджеры</div>
      <div className="rating-list">
        {rows.map((m) => (
          <button
            key={m.id}
            className="rating-manager"
            onClick={() => onPickManager(m.id)}
            disabled={m.count === 0}
          >
            <span className="avatar sm">{m.initials}</span>
            <span className="rating-manager-main">
              <span className="rating-manager-name">{m.name}</span>
              <span className="rating-manager-sub">
                {m.count
                  ? `${withCount(m.count, SCORES)} · ${m.load} в работе`
                  : `Без оценок · ${m.load} в работе`}
              </span>
            </span>
            {m.count ? (
              <>
                <Stars value={m.overall} size="sm" />
                <span className="rating-manager-score tnum">{formatScore(m.overall)}</span>
              </>
            ) : (
              <span className="rating-manager-none">нет оценок</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ─────────────── Отзывы одного менеджера ─────────────── */

function Reviews({ user, managerId, deals, onBack, onSelectDeal }) {
  const manager = findUser(managerId);
  const own = deals.filter((d) => d.manager === managerId);
  const stats = ratingOf(own);
  const items = feedbackOf(own);

  /* Открыт ровно один отзыв. Развернуть все сразу можно было бы, но
     тогда список перестаёт быть списком: три абзаца текста подряд
     читаются дольше, чем десять строк с именами и баллами. */
  const [open, setOpen] = useState(null);

  return (
    <div className="rating-details">
      <div className="details-head">
        <span className="avatar lg">{manager?.initials}</span>
        <div className="details-id">
          <h2 className="details-name">{manager?.name}</h2>
          <span className="details-stage">
            {stats.count ? `${formatScore(stats.overall)} · ${withCount(stats.count, SCORES)}` : 'Оценок нет'}
          </span>
        </div>
      </div>

      {onBack ? (
        <button className="rating-back" onClick={onBack}>
          <span className="rating-back-arrow" aria-hidden="true">←</span>
          Все менеджеры
        </button>
      ) : null}

      {stats.count === 0 ? (
        <p className="panel-empty">
          {user.role === 'manager'
            ? 'Оценок пока нет. Клиент ставит их в момент выдачи автомобиля — окно отзыва откроется само.'
            : 'У этого менеджера пока нет оценённых сделок.'}
        </p>
      ) : (
        <>
          {/* Критерии обведены карточкой, а список клиентов под ними
              идёт открытым списком. Раньше оба шли подряд одинаковыми
              строками с именем слева и звёздами справа, и граница
              между «средние по трём критериям» и «вот кто их поставил»
              пропадала: читатель принимал первые три строки за трёх
              первых клиентов. Разной подписи над блоками для этого
              оказалось мало — нужен разный вид. */}
          <div className="panel-title">По критериям</div>
          <div className="panel-card rating-criteria">
            {stats.rows.map((row) => (
              <div className="rating-criterion" key={row.id}>
                <span className="rating-criterion-name">{row.name}</span>
                <Stars value={row.value} size="sm" />
                <span className="rating-criterion-value tnum">{formatScore(row.value)}</span>
              </div>
            ))}
          </div>

          <div className="panel-title">Кто оценил</div>
          <div className="rating-list">
            {items.map((deal) => {
              const score = dealScore(deal.rating);
              const expanded = open === deal.id;

              return (
                <div className={`rating-item${expanded ? ' open' : ''}`} key={deal.id}>
                  <button
                    className="rating-client"
                    onClick={() => setOpen(expanded ? null : deal.id)}
                    aria-expanded={expanded}
                  >
                    <span className="avatar sm">{initialsOf(deal.name)}</span>
                    <span className="rating-client-main">
                      <span className="rating-client-name">{deal.name}</span>
                      <span className="rating-client-sub">
                        {deal.car} · {formatDate(deal.rating.at ?? deal.soldAt)}
                      </span>
                    </span>
                    <Stars value={score} size="sm" />
                    <span className="rating-client-score tnum">{formatScore(score)}</span>
                  </button>

                  {expanded ? (
                    <div className="rating-open">
                      <dl className="details-list">
                        {RATING_CRITERIA.map((c) => (
                          <div className="details-row" key={c.id}>
                            <dt>{c.name}</dt>
                            <dd className="rating-open-stars">
                              <Stars value={deal.rating[c.id]} size="sm" />
                              <span className="tnum">{deal.rating[c.id]}</span>
                            </dd>
                          </div>
                        ))}
                      </dl>

                      {/* Отсутствие комментария показывается словами.
                          Пустое место на его месте читается как сбой:
                          непонятно, клиент промолчал или текст потерян */}
                      {deal.rating.comment ? (
                        <blockquote className="rating-comment">{deal.rating.comment}</blockquote>
                      ) : (
                        <p className="rating-nocomment">Комментарий клиент не оставил.</p>
                      )}

                      <button
                        className="btn-quiet sm full"
                        onClick={() => onSelectDeal?.(deal.id)}
                      >
                        Открыть сделку
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
