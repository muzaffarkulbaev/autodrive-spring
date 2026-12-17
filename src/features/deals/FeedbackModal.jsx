import { useState } from 'react';
import Modal from '../../components/Modal.jsx';
import { StarPicker } from '../../components/Stars.jsx';
import { RATING_CRITERIA, RATING_IDS } from '../../data/model.js';

/* Отзыв клиента при выдаче.

   Окно открывается в последнем действии сделки — когда менеджер
   нажимает «Автомобиль выдан». Планшет разворачивают к клиенту, он
   ставит три оценки и, если хочет, пишет пару строк.

   Комментарий необязателен по-настоящему: большинство клиентов
   ничего не пишет, и поле, которое нельзя пропустить, они заполняли
   бы точкой. Звёзды, наоборот, требуются — три клика не тяжелее
   отказа, а отзыв без оценок не рейтинг, а просто текст.

   Выдать машину без отзыва всё равно можно отдельной кнопкой.
   Клиент вправе отказаться оценивать, и упереться в это на самом
   последнем шаге сделки — худшее, что может сделать интерфейс:
   машина уже у него, а закрыть сделку в программе нельзя. */

const MAX_COMMENT = 400;

export default function FeedbackModal({ deal, onSubmit, onSkip, onClose }) {
  const [stars, setStars] = useState({});
  const [comment, setComment] = useState('');

  const complete = RATING_IDS.every((id) => stars[id]);

  const submit = () => {
    if (!complete) return;
    onSubmit({ ...stars, comment: comment.trim() || null });
  };

  return (
    <Modal
      title="Отзыв клиента"
      subtitle={`${deal.name} · ${deal.car}`}
      className="feedback-modal"
      onClose={onClose}
      footer={
        <>
          {/* Тихая кнопка, а не равноправная: отказ от оценки —
              законный, но не тот исход, ради которого окно открыли */}
          <button className="btn-quiet" onClick={onSkip}>
            Выдать без оценки
          </button>
          <button className="btn-accent sm" disabled={!complete} onClick={submit}>
            Сохранить отзыв
          </button>
        </>
      }
    >
      <p className="action-hint">
        Передайте планшет клиенту. Оценки видит менеджер и руководитель салона.
      </p>

      <div className="feedback-form">
        {RATING_CRITERIA.map((c) => (
          <div className="feedback-q" key={c.id}>
            <span className="feedback-question">{c.question}</span>
            <span className="feedback-hint">{c.hint}</span>
            <StarPicker
              label={c.question}
              value={stars[c.id] ?? 0}
              onChange={(n) => setStars((s) => ({ ...s, [c.id]: n }))}
            />
          </div>
        ))}
      </div>

      <label className="login-field">
        <span className="login-label">Комментарий — по желанию</span>
        <textarea
          className="input feedback-comment"
          rows={3}
          maxLength={MAX_COMMENT}
          value={comment}
          placeholder="Что понравилось или чего не хватило"
          onChange={(e) => setComment(e.target.value)}
        />
      </label>

      {!complete ? (
        <p className="action-note">Поставьте все три оценки, чтобы сохранить отзыв.</p>
      ) : null}
    </Modal>
  );
}
