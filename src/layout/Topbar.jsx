import { useEffect, useRef } from 'react';
import { IconBell, IconSearch } from '../components/Icon.jsx';

/* Хедер взят из UXerFlow, но урезан до трёх вещей: название раздела,
   поиск и уведомления. Остальное из шаблона не переносим. */

export default function Topbar({ user, pageTitle }) {
  const searchRef = useRef(null);

  useEffect(() => {
    const focusSearch = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <span className="page-name topbar-current-page">{pageTitle}</span>
        <div className="topbar-search">
          <IconSearch width={17} height={17} />
          <input ref={searchRef} type="search" placeholder="Поиск по клиентам, сделкам, автомобилям..." aria-label="Поиск" />
          <kbd>Ctrl + K</kbd>
        </div>
      </div>

      <div className="topbar-right">
        <button className="icon-btn" title="Уведомления" aria-label="Уведомления">
          <IconBell />
          <span className="badge-dot" />
        </button>
        <div className="topbar-user">
          <span className="avatar">{user.initials}</span>
          <span className="topbar-user-meta"><strong>{user.name}</strong><small>{user.roleLabel}</small></span>
        </div>
      </div>
    </header>
  );
}
