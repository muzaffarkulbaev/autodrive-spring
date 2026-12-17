import { useEffect, useRef, useState } from 'react';
import {
  IconSettings, IconRefresh, IconLogout, IconCheck, IconSun, IconMoon,
} from '../components/Icon.jsx';
import { useStore, store } from '../store/useStore.js';

/* Окно профиля. Открывается и от кнопки в сайдбаре, и от аватара
   в свёрнутом меню.

   Сброс данных двухшаговый: первое нажатие переводит кнопку в состояние
   подтверждения. Это необратимое действие, и одного случайного клика для
   него мало. */

export default function ProfileMenu({ user, anchor = 'sidebar', onClose, onReset, onLogout }) {
  const [confirming, setConfirming] = useState(false);
  const ref = useRef(null);
  const ui = useStore().ui;
  const sections = ui.sections;
  const dark = (ui.theme ?? 'dark') === 'dark';

  useEffect(() => {
    const onDown = (e) => {
      if (ref.current?.contains(e.target)) return;
      /* Клик по самой кнопке профиля пропускаем: иначе она сначала
         закроет меню как «клик снаружи», а следом её onClick откроет его
         заново — и кнопка перестанет работать на закрытие. */
      if (e.target.closest?.('[data-profile-toggle]')) return;
      onClose();
    };
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div className={`profile-menu ${anchor}`} ref={ref} role="menu">
      <div className="profile-menu-head">
        <span className="avatar lg">{user.initials}</span>
        <span className="profile-meta">
          <span className="profile-name">{user.name}</span>
          <span className="profile-role">{user.roleLabel}</span>
        </span>
      </div>

      <div className="profile-menu-body">
        <button
          className="menu-item"
          onClick={() => store.setTheme(dark ? 'light' : 'dark')}
        >
          {dark ? <IconSun /> : <IconMoon />}
          {dark ? 'Светлая тема' : 'Тёмная тема'}
        </button>

        {/* Настройки вида. Сюда же возвращается таймлайн, скрытый
            крестиком в списке: иначе выключить его можно, а включить
            обратно — негде */}
        <button
          className="menu-item"
          onClick={() => store.toggleSection('rowTimeline')}
        >
          <IconSettings />
          Таймлайн в списке
          {sections.rowTimeline ? <IconCheck className="menu-check" /> : null}
        </button>

        <button
          className={`menu-item${confirming ? ' danger' : ''}`}
          onClick={() => (confirming ? onReset() : setConfirming(true))}
        >
          <IconRefresh />
          {confirming ? 'Точно сбросить? Нажмите ещё раз' : 'Сбросить демо-данные'}
        </button>

        <div className="menu-sep" />

        <button className="menu-item" onClick={onLogout}>
          <IconLogout />
          Выйти
        </button>

        {/* Видно, какая именно сборка открыта — иначе легко смотреть
            на старый скачанный файл и не понимать, почему нет правок */}
        <div className="build-stamp">Сборка от {__BUILD__}</div>
      </div>
    </div>
  );
}
