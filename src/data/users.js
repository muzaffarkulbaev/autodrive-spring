/* Сотрудники салона. Филиалов нет — в v1 они были, в v2 убраны.

   Состав по спеке: 3 оператора, 5 менеджеров, руководитель, админ.
   Логины и пароли демонстрационные, показываются прямо на экране входа. */

export const ROLES = {
  operator: { id: 'operator', name: 'Оператор', hint: 'Колл-центр: принимает звонки и передаёт заявки' },
  manager: { id: 'manager', name: 'Менеджер', hint: 'Ведёт сделку от заявки до выдачи' },
  head: { id: 'head', name: 'Руководитель', hint: 'Показатели и работа менеджеров' },
  admin: { id: 'admin', name: 'Администратор', hint: 'Полный доступ' },
};

export const roleName = (id) => ROLES[id]?.name ?? id;

const initials = (name) =>
  name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

const make = (id, role, name, login, password) => ({
  id,
  role,
  name,
  login,
  password,
  initials: initials(name),
  roleLabel: ROLES[role].name,
});

export const USERS = [
  make('mgr-1', 'manager', 'Азиз Рахимов', 'm.1', 'mgr2026'),
  make('mgr-2', 'manager', 'Дилшод Кариев', 'm.2', 'mgr2026'),
  make('mgr-3', 'manager', 'Санжар Юсупов', 'm.3', 'mgr2026'),
  make('mgr-4', 'manager', 'Малика Ниязова', 'm.4', 'mgr2026'),
  make('mgr-5', 'manager', 'Тимур Алиев', 'm.5', 'mgr2026'),

  make('op-1', 'operator', 'Нодира Юсупова', 'op.1', 'op2026'),
  make('op-2', 'operator', 'Гулнора Хакимова', 'op.2', 'op2026'),
  make('op-3', 'operator', 'Бекзод Салимов', 'op.3', 'op2026'),

  make('head-1', 'head', 'Рустам Абдуллаев', 'head', 'head2026'),
  make('admin-1', 'admin', 'Администратор', 'admin', 'admin2026'),
];

export const MANAGERS = USERS.filter((u) => u.role === 'manager');
export const OPERATORS = USERS.filter((u) => u.role === 'operator');

export const findUser = (id) => USERS.find((u) => u.id === id) ?? null;
export const userName = (id) => findUser(id)?.name ?? '';

export const findByLogin = (login, password) =>
  USERS.find((u) => u.login === login && u.password === password) ?? null;

/** Сколько сделок у менеджера в работе.

    Завершённые не считаются, даже пока лежат на доске до конца дня:
    проданная машина не занимает время менеджера, и учитывать её как
    нагрузку — значит недогружать человека, который просто хорошо
    отработал. */
export function managerLoad(deals) {
  const load = Object.fromEntries(MANAGERS.map((m) => [m.id, 0]));
  for (const d of deals) {
    if (d.archived || d.stage === 'sold' || d.stage === 'lost') continue;
    if (load[d.manager] !== undefined) load[d.manager] += 1;
  }
  return load;
}

/* Кому уйдёт заявка, здесь больше не решается. Раньше рядом лежал
   leastLoadedManager — «менеджеру с наименьшей загрузкой», — но правило
   сменилось: первым спрашивают рейтинг, и загрузка только ограничивает
   отрыв лучшего. Новое правило живёт в features/deals/rating.js, потому
   что зависит от оценок клиентов, а справочник сотрудников о них знать
   не должен. */
