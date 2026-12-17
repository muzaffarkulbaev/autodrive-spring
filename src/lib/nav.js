import {
  IconDashboard, IconDeals, IconCar, IconArchive, IconPhone, IconUsers, IconChart,
} from '../components/Icon.jsx';

/* Разделы и доступ по ролям.

   Оператор работает в своём разделе заявок и не видит ни канбана, ни
   списков менеджера — так решено в спеке. Руководитель и админ пока
   получают одинаковый набор: чем именно админ отличается, ещё не решено
   (открытый вопрос 2 в спеке). */

export const NAV = [
  {
    label: 'Работа',
    items: [
      { id: 'leads', title: 'Заявки', Icon: IconPhone, roles: ['operator'] },
      { id: 'dashboard', title: 'Дашборд', Icon: IconDashboard, roles: ['manager', 'head', 'admin'] },
      { id: 'deals', title: 'Сделки', Icon: IconDeals, roles: ['manager', 'head', 'admin'] },
      /* Аналитика доступна и менеджеру: рейтинг он должен видеть про
         себя, а не только руководитель про него */
      { id: 'analytics', title: 'Аналитика', Icon: IconChart, roles: ['manager', 'head', 'admin'] },
    ],
  },
  {
    label: 'Справочники',
    items: [
      { id: 'cars', title: 'Автомобили', Icon: IconCar, roles: ['manager', 'head', 'admin'] },
      /* «Клиенты», а не «Архив»: раздел показывает всю базу, включая
         тех, кто сейчас в работе */
      { id: 'archive', title: 'Клиенты', Icon: IconArchive, roles: ['manager', 'head', 'admin'] },
      { id: 'team', title: 'Менеджеры', Icon: IconUsers, roles: ['head', 'admin'] },
    ],
  },
];

/** Права, а не только меню: сюда добавляются проверки действий по мере
    появления самих действий на этапах 4 и 12. */
/* canBookSlot — записать клиента прямо из календаря, кликом по
   свободному часу.

   Только у менеджера. Руководитель и админ смотрят на календарь
   как на сводку работы салона: запись оттуда попала бы в чей-то
   личный список приёмов, и непонятно, в чей именно — у них перед
   глазами все менеджеры сразу. Оператор до календаря не доходит:
   у него свой раздел заявок, и передавать клиента дальше он должен
   менеджеру, а не ставить встречу за него. */
export const ACCESS = {
  operator: { canCreateLead: true, canWorkDeals: false, canSeeTeam: false, canBookSlot: false },
  manager: { canCreateLead: true, canWorkDeals: true, canSeeTeam: false, canBookSlot: true },
  head: { canCreateLead: false, canWorkDeals: true, canSeeTeam: true, canBookSlot: false },
  admin: { canCreateLead: true, canWorkDeals: true, canSeeTeam: true, canBookSlot: false },
};

export const can = (role, action) => Boolean(ACCESS[role]?.[action]);

export const navForRole = (role) =>
  NAV.map((s) => ({ ...s, items: s.items.filter((i) => i.roles.includes(role)) })).filter(
    (s) => s.items.length > 0
  );

export const flatNav = (role) => navForRole(role).flatMap((s) => s.items);

const ALL = NAV.flatMap((s) => s.items);

export const titleOf = (id) => ALL.find((i) => i.id === id)?.title ?? '';

/** Раздел, который открывается сразу после входа */
export const homeFor = (role) => (role === 'operator' ? 'leads' : 'dashboard');
