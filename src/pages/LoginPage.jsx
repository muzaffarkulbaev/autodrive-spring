import { useMemo, useState } from 'react';
import { USERS, ROLES, findByLogin } from '../data/users.js';
import { IconCheck } from '../components/Icon.jsx';

/* Экран входа.

   Пароль здесь настоящий, но демонстрационный: он подставляется сам при
   выборе сотрудника. Заставлять набирать его руками в демо-проекте — это
   трение без выигрыша, а поле оставлено, чтобы вход выглядел входом. */

const ROLE_ORDER = ['manager', 'operator', 'head', 'admin'];

export default function LoginPage({ onLogin }) {
  const [role, setRole] = useState('manager');
  const [userId, setUserId] = useState('mgr-1');
  const [password, setPassword] = useState('mgr2026');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const people = useMemo(() => USERS.filter((u) => u.role === role), [role]);
  const selected = people.find((u) => u.id === userId) ?? people[0];

  const chooseRole = (id) => {
    const first = USERS.find((u) => u.role === id);
    setRole(id);
    setUserId(first.id);
    setPassword(first.password);
    setError('');
  };

  const choosePerson = (u) => {
    setUserId(u.id);
    setPassword(u.password);
    setError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    const user = findByLogin(selected.login, password);
    if (!user) {
      setError('Неверный пароль');
      return;
    }
    setBusy(true);
    try {
      await onLogin(user, password);
    } catch (loginError) {
      setError(loginError.message || 'Не удалось войти');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="login-head">
          <span className="product-mark">
            <span className="mark-dot" />
            AutoDrive
          </span>
          <p className="login-sub">CRM автосалона · официальный дилер BYD</p>
        </div>

        <div className="login-field">
          <span className="login-label">Роль</span>
          <div className="role-grid">
            {ROLE_ORDER.map((id) => (
              <button
                type="button"
                key={id}
                className={`role-tile${role === id ? ' active' : ''}`}
                onClick={() => chooseRole(id)}
                aria-pressed={role === id}
              >
                <span className="role-name">{ROLES[id].name}</span>
                <span className="role-hint">{ROLES[id].hint}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="login-field">
          <span className="login-label">Сотрудник</span>
          <div className="people">
            {people.map((u) => (
              <button
                type="button"
                key={u.id}
                className={`person${selected.id === u.id ? ' active' : ''}`}
                onClick={() => choosePerson(u)}
                aria-pressed={selected.id === u.id}
              >
                <span className="avatar">{u.initials}</span>
                <span className="person-name">{u.name}</span>
                {selected.id === u.id ? <IconCheck className="person-check" /> : null}
              </button>
            ))}
          </div>
        </div>

        <div className="login-row">
          <label className="login-field grow">
            <span className="login-label">Логин</span>
            <input className="input" value={selected.login} readOnly />
          </label>
          <label className="login-field grow">
            <span className="login-label">Пароль</span>
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError('');
              }}
            />
          </label>
        </div>

        {error ? <p className="login-error">{error}</p> : null}

        <button className="btn-accent" type="submit" disabled={busy}>
          {busy ? 'Подключение…' : `Войти как ${selected.name.split(' ')[0]}`}
        </button>

        <p className="login-note">
          Демонстрационный вход: пароль подставляется автоматически при выборе сотрудника.
        </p>
      </form>
    </div>
  );
}
