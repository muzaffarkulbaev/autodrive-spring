import { navForRole } from '../lib/nav.js';
import { IconPanelToggle } from '../components/Icon.jsx';

export default function Sidebar({ role, route, onNavigate, onCollapse, user, onProfile, badges = {} }) {
  const sections = navForRole(role);

  return (
    <nav className="sidebar" aria-label="Разделы">
      <div className="sidebar-head">
        <div className="sidebar-brand" aria-label="AutoDrive CRM">
          <svg viewBox="0 0 116 27" fill="none" aria-hidden="true">
            <path d="M5 21c7-2 11-6 16-8 5-2 14-3 19-3l9-5c6-3 18-4 29-3 9 1 17 4 25 8l9 3" />
            <path d="M20 22c7-6 20-8 37-8h30c8 0 17 2 24 6" />
          </svg>
          <span>AutoDrive <b>CRM</b></span>
        </div>
        <button
          className="panel-toggle"
          onClick={onCollapse}
          title="Свернуть меню"
          aria-label="Свернуть меню"
        >
          <IconPanelToggle side="left" />
        </button>
      </div>

      {sections.map((section) => (
        <div className="nav-section" key={section.label}>
          <div className="nav-label">{section.label}</div>
          {section.items.map(({ id, title, Icon }) => (
            <button
              key={id}
              className={`nav-item${route === id ? ' active' : ''}`}
              onClick={() => onNavigate(id)}
              aria-current={route === id ? 'page' : undefined}
            >
              <span className="icon">
                <Icon />
              </span>
              <span className="nav-text">{title}</span>
              {badges[id] ? <span className="nav-badge tnum">{badges[id]}</span> : null}
            </button>
          ))}
        </div>
      ))}

      <div className="sidebar-footer">
        {/* Окно профиля с настройками и сбросом данных — этап 2 */}
        <button
          className="profile-btn"
          onClick={onProfile}
          data-profile-toggle
          title="Профиль и настройки"
        >
          <span className="avatar">{user.initials}</span>
          <span className="profile-meta">
            <span className="profile-name">{user.name}</span>
            <span className="profile-role">{user.roleLabel}</span>
          </span>
        </button>
      </div>
    </nav>
  );
}
