import { flatNav } from '../lib/nav.js';
import { IconPanelToggle } from '../components/Icon.jsx';

/* Пока панель свёрнута, её место занимает плавающая полоска.
   У левой — иконки всех разделов и аватар пользователя, чтобы при
   свёрнутом меню не пропадала ни навигация, ни доступ к профилю. */

export function FloatBarLeft({ role, route, onNavigate, onRestore, user, onProfile }) {
  return (
    <div className="float-bar left" role="toolbar" aria-label="Разделы">
      {flatNav(role).map(({ id, title, Icon }) => (
        <button
          key={id}
          className={`bar-item${route === id ? ' active' : ''}`}
          onClick={() => onNavigate(id)}
          title={title}
          aria-label={title}
        >
          <Icon />
        </button>
      ))}

      <span className="bar-sep" />

      <button
        className="bar-item bar-avatar"
        onClick={onProfile}
        data-profile-toggle
        title={`${user.name} — профиль и настройки`}
        aria-label="Профиль и настройки"
      >
        {user.initials}
      </button>

      <button className="bar-item" onClick={onRestore} title="Развернуть меню" aria-label="Развернуть меню">
        <IconPanelToggle side="left" />
      </button>
    </div>
  );
}

export function FloatBarRight({ onRestore }) {
  return (
    <div className="float-bar right" role="toolbar" aria-label="Панель деталей">
      <button
        className="bar-item"
        onClick={onRestore}
        title="Развернуть панель"
        aria-label="Развернуть панель деталей"
      >
        <IconPanelToggle side="right" />
      </button>
    </div>
  );
}
