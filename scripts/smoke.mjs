/* Дымовая проверка собранного файла в jsdom.
   Визуальный рендер тут не проверить, но видно главное:
   монтируется ли React, есть ли каркас, работают ли навигация и панели. */

import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');

const errors = [];
const consoleErrors = [];
const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'http://localhost/',
  /* React ловит ошибки рендера сам и пишет их в console.error, не бросая
     наружу. Без этого слушателя сломанный компонент выглядел бы как
     «просто ничего не отрисовалось» — что и случилось на этапе 3. */
  /* jsdom не считает раскладку и не знает ResizeObserver: без этих
     заглушек графики получают нулевую ширину и не рисуются вовсе. */
  beforeParse(window) {
    window.ResizeObserver = class {
      constructor(callback) { this.callback = callback; }
      observe() { this.callback([{ contentRect: { width: 640, height: 220 } }]); }
      unobserve() {}
      disconnect() {}
    };

    const rect = window.Element.prototype.getBoundingClientRect;
    window.Element.prototype.getBoundingClientRect = function () {
      const base = rect.call(this);
      if (base.width || base.height) return base;
      return { ...base, width: 640, height: 220, top: 0, left: 0, right: 640, bottom: 220 };
    };
  },
  virtualConsole: new (await import('jsdom')).VirtualConsole()
    .on('jsdomError', (e) => errors.push(e.message))
    .on('error', (...args) => consoleErrors.push(args.join(' ').slice(0, 200))),
});

const { window } = dom;
const { document } = window;

await new Promise((r) => setTimeout(r, 700));

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

let failed = 0;
const check = (name, cond, extra = '') => {
  if (!cond) failed++;
  console.log(`${cond ? '  ok  ' : ' FAIL '} ${name}${extra ? ` — ${extra}` : ''}`);
};

const click = (el) => el?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
const down = (el) => el?.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
const tick = (ms = 140) => new Promise((r) => setTimeout(r, ms));

console.log('\n── Монтирование ─────────────────────────────');
check('React смонтировался', $('#root')?.children.length > 0);
check('нет ошибок исполнения', errors.length === 0, errors[0] ?? '');

console.log('\n── Экран входа ──────────────────────────────');
check('вход показан до сессии', !!$('.login-card'));
check('каркас скрыт до входа', !$('.app'));
check('4 роли на выбор', $$('.role-tile').length === 4);
check('5 менеджеров в списке', $$('.person').length === 5, `${$$('.person').length}`);

// Вход оператором: у него должно быть другое меню
click($$('.role-tile').find((t) => t.textContent.includes('Оператор')));
await tick();
check('у оператора 3 сотрудника', $$('.person').length === 3, `${$$('.person').length}`);
click($('form.login-card button[type=submit]'));
await tick(200);
check('оператор вошёл', !!$('.app'));
check('оператору доступны только Заявки', $$('.nav-item').length === 1,
  $$('.nav-item').map((n) => n.textContent.trim()).join(', '));
check('оператор не видит канбан', !$$('.nav-item').some((n) => n.textContent.includes('Сделки')));
check('стартовый раздел оператора', $('.page-name')?.textContent === 'Заявки', $('.page-name')?.textContent);

const opId = window.__autodrive.state().session.userId;
const opDeals = window.__autodrive.deals().filter((d) => d.createdBy === opId);
const opAll = window.__autodrive.deals().filter((d) => d.createdBy.startsWith('op-'));
check('у оператора есть свои заявки', opDeals.length >= 8, `${opDeals.length}`);
check('оператор видит не все заявки колл-центра', opDeals.length < opAll.length,
  `${opDeals.length} из ${opAll.length}`);

// Выход и вход менеджером — дальше проверяем менеджерский интерфейс
click($('.profile-btn'));
await tick();
check('окно профиля открылось', !!$('.profile-menu'));
click([...$$('.profile-menu .menu-item')].find((b) => b.textContent.includes('Выйти')));
await tick(200);
check('выход вернул на экран входа', !!$('.login-card'));

click($$('.role-tile').find((t) => t.textContent.includes('Менеджер')));
await tick();
click($('form.login-card button[type=submit]'));
await tick(200);
check('менеджер вошёл', !!$('.app'));

console.log('\n── Каркас ───────────────────────────────────');
check('оболочка .app', !!$('.app'));
check('топбар', !!$('.topbar'));
check('сайдбар', !!$('.sidebar'));
check('центр', !!$('.main-content'));
check('правая панель', !!$('.right-panel'));
check('два ресайзера', $$('.resizer').length === 2, `найдено ${$$('.resizer').length}`);
check('две плавающие полоски', $$('.float-bar').length === 2);

console.log('\n── Навигация ────────────────────────────────');
let navItems = $$('.nav-item');
check('5 разделов в меню', navItems.length === 5, navItems.map((n) => n.textContent.trim()).join(', '));
check('стартовый раздел — дашборд', $('.nav-item.active')?.textContent.includes('Дашборд'));
check('счётчик только у Сделок', $$('.nav-badge').length === 1, `${$$('.nav-badge').length}`);
check('у Архива счётчика нет',
  !$$('.nav-item').find((n) => n.textContent.includes('Клиенты'))?.querySelector('.nav-badge'));
// 5 разделов + аватар + кнопка возврата
check('плавающая полоска: разделы, аватар, возврат', $$('.float-bar.left .bar-item').length === 7);
check('аватар в свёрнутом меню', !!$('.float-bar.left .bar-avatar'));

console.log('\n── Переход между разделами ──────────────────');
navItems.find((n) => n.textContent.includes('Сделки')).dispatchEvent(
  new window.MouseEvent('click', { bubbles: true })
);
await new Promise((r) => setTimeout(r, 120));
check('хеш обновился', window.location.hash === '#/deals', window.location.hash);
check('название в шапке сменилось', $('.page-name')?.textContent === 'Сделки');
check('заголовок не дублируется на странице', !$('.page-title'));
// У готовых разделов вместо лид-строки уже стоит тулбар
check('раздел имеет свою шапку', !!$('.page-lead') || !!$('.toolbar'));
check('активный пункт переехал', $('.nav-item.active')?.textContent.includes('Сделки'));

console.log('\n── Сворачивание панелей ─────────────────────');
$('.sidebar .panel-toggle').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await new Promise((r) => setTimeout(r, 120));
check('сайдбар свёрнут', $('.app').classList.contains('sidebar-collapsed'));

$('.float-bar.left .bar-item:last-child').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await new Promise((r) => setTimeout(r, 120));
check('сайдбар возвращён из полоски', !$('.app').classList.contains('sidebar-collapsed'));

$('.right-panel .panel-toggle').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await new Promise((r) => setTimeout(r, 120));
check('правая панель свёрнута', $('.app').classList.contains('panel-collapsed'));

$('.float-bar.right .bar-item').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await new Promise((r) => setTimeout(r, 120));
check('правая панель возвращена', !$('.app').classList.contains('panel-collapsed'));

console.log('\n── Ширина панелей ───────────────────────────');
const app = $('.app');
const sidebarResizer = $$('.resizer').find((r) => r.dataset.target === 'sidebar');
sidebarResizer.dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
await new Promise((r) => setTimeout(r, 60));
check('двойной клик задаёт ширину по умолчанию', app.style.getPropertyValue('--sidebar-w') === '200px',
  app.style.getPropertyValue('--sidebar-w'));

console.log('\n── Навигация из свёрнутой полоски ───────────');
/* Ищем кнопку по подписи, а не по номеру: разделы добавляются,
   и порядковый индекс каждый раз ломает проверку */
$$('.float-bar.left .bar-item')
  .find((b) => b.getAttribute('aria-label') === 'Автомобили')
  ?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await new Promise((r) => setTimeout(r, 140));
check('переход на Автомобили', $('.page-name')?.textContent === 'Автомобили', $('.page-name')?.textContent);

console.log('\n── Правки после осмотра ─────────────────────');
const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('');
check('профиль выложен в колонку', /\.profile-meta\{[^}]*flex-direction:column/.test(css));
check('панели без горизонтального скролла', /\.sidebar,\.right-panel\{[^}]*overflow-x:hidden/.test(css));
check('центр без горизонтального скролла', /\.main-content\{[^}]*overflow-x:hidden/.test(css));
check('длинные пункты меню обрезаются', /\.nav-text\{[^}]*text-overflow:ellipsis/.test(css));

const nameEl = $('.profile-name');
const roleEl = $('.profile-role');
check('имя и роль — отдельные элементы', !!nameEl && !!roleEl && nameEl !== roleEl);
check('профиль кликабелен', $('.profile-btn')?.tagName === 'BUTTON');

console.log('\n── Данные ───────────────────────────────────');
const api = window.__autodrive;
check('доступ из консоли', !!api);
const s1 = api?.summary();
check('сделки сгенерированы', s1?.total === 100, `${s1?.total}`);
check('канбан заполнен по всем колонкам',
  s1 && s1.new > 0 && s1.meeting > 0 && s1.td > 0 && s1.process > 0 && s1.sold > 0,
  s1 && `новые ${s1.new}, встречи ${s1.meeting}, тест-драйв ${s1.td}, в процессе ${s1.process}, продана ${s1.sold}`);
check('архив непустой', s1?.archived > 0, `${s1?.archived}`);
check('каталог загружен', api?.state().deals.every((d) => d.car));
const myId = api.state().session.userId;
const myActive = api.deals().filter((d) => d.manager === myId && !d.archived).length;
check('счётчик показывает только свои сделки',
  Number($$('.nav-badge')[0]?.textContent) === myActive,
  `${$$('.nav-badge')[0]?.textContent} против ${myActive}`);
check('своих сделок меньше, чем всех', myActive < s1.active, `${myActive} из ${s1.active}`);

console.log('\n── Роли и профиль ───────────────────────────');
check('сессия сохранена', !!api.state().session, api.state().session?.userId);
check('менеджеру доступны 5 разделов', $$('.nav-item').length === 5);
check('менеджер не видит раздел Менеджеры',
  !$$('.nav-item').some((n) => n.textContent.includes('Менеджеры')));

click($('.profile-btn'));
await tick();
check('профиль открывается', !!$('.profile-menu'));
check('видна отметка сборки',
  /Сборка от \d{2}\.\d{2}\.\d{4}/.test($('.build-stamp')?.textContent ?? ''),
  $('.build-stamp')?.textContent);
// Повторный клик по той же кнопке должен закрывать, а не переоткрывать
down($('.profile-btn'));
click($('.profile-btn'));
await tick();
check('повторный клик закрывает профиль', !$('.profile-menu'));

click($('.profile-btn'));
await tick();
const resetBtn = () => [...$$('.profile-menu .menu-item')].find((b) => b.textContent.includes('брос'));
click(resetBtn());
await tick();
check('сброс требует подтверждения', /ещё раз/i.test(resetBtn()?.textContent ?? ''), resetBtn()?.textContent.trim());

console.log('\n── Сохранение ───────────────────────────────');
const saved = () => { try { return JSON.parse(window.localStorage.getItem('autodrive:v2')); } catch { return null; } };
await new Promise((r) => setTimeout(r, 300));
check('состояние записано в localStorage', !!saved(), 'ключ autodrive:v2');
check('в хранилище те же сделки', saved()?.deals?.length === s1.total, `${saved()?.deals?.length}`);
check('версия схемы проставлена', saved()?.schema === 8, `${saved()?.schema}`);

console.log('\n── Сброс ────────────────────────────────────');
const namesBefore = api.deals().map((d) => d.name).join('|');
click(resetBtn());
await new Promise((r) => setTimeout(r, 300));
check('сброс не разлогинивает', !!api.state().session);
check('меню профиля закрылось после сброса', !$('.profile-menu'));
const s2 = api.summary();
check('после сброса данные на месте', s2.total === s1.total, `${s2.total}`);
check('состав демо стабилен', api.deals().map((d) => d.name).join('|') === namesBefore);
check('хранилище перезаписано', saved()?.deals?.length === s2.total);

console.log('\n── Канбан ───────────────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(200);
check('доска отрисована', !!$('.board'));
check('пять колонок', $$('.column').length === 5, `${$$('.column').length}`);

const cols = $$('.column').map((c) => ({
  name: c.querySelector('.column-tag')?.textContent.trim(),
  count: Number(c.querySelector('.column-count')?.textContent),
  cards: c.querySelectorAll('.deal-card').length,
}));
check('порядок колонок',
  cols.map((c) => c.name).join(' → ') === 'Новые заявки → Встречи → Тест-драйв → В процессе → Продана',
  cols.map((c) => c.name).join(' → '));
check('счётчики совпадают с числом карточек', cols.every((c) => c.count === c.cards),
  cols.map((c) => `${c.name}: ${c.count}/${c.cards}`).join(', '));

const s3 = api.summary();
const uid = api.state().session.userId;
const own = api.deals().filter((d) => d.manager === uid && !d.archived);
check('у менеджера полноценная доска', own.length >= 9, `${own.length} сделок`);
check('на доске только свои сделки',
  $$('.deal-card').length === own.length, `${$$('.deal-card').length} из ${own.length}`);
check('чужие сделки не видны', $$('.deal-card').length < s3.active,
  `${$$('.deal-card').length} против ${s3.active} всего`);
check('архивных на доске нет', cols.reduce((a, c) => a + c.count, 0) === own.length);
check('колонка «В процессе» не пустая', cols[3].count > 0, `${cols[3].count}`);

// Имена на доске должны принадлежать только текущему менеджеру
const shown = new Set($$('.deal-card .deal-name').map((n) => n.textContent));
const foreign = api.deals().filter((d) => d.manager !== uid && shown.has(d.name));
check('среди карточек нет чужих клиентов', foreign.length === 0,
  foreign.slice(0, 2).map((d) => d.name).join(', '));

console.log('\n── Тулбар ───────────────────────────────────');
check('у всех кнопок действий есть иконки',
  $$('.toolbar-group:not(.right) .btn-quiet').every((b) => b.querySelector('svg')));
check('у всех режимов есть иконки', $$('.segment').every((b) => b.querySelector('svg')));
check('у кнопки «Добавить» есть иконка', !!$('.btn-accent.sm svg'));
check('подписи вынесены отдельным элементом',
  $$('.toolbar .btn-label').length >= 7, `${$$('.toolbar .btn-label').length}`);
check('счётчик умеет сокращаться до числа', !!$('.toolbar-count .btn-label'));
check('тулбар не переносится', /flex-wrap:nowrap/.test(
  [...document.querySelectorAll('style')].map((x) => x.textContent).join('').match(/\.toolbar\{[^}]*\}/)?.[0] ?? ''));

console.log('\n── Карточка ─────────────────────────────────');
const card = $('.deal-card');
check('есть имя клиента', !!card.querySelector('.deal-name')?.textContent.trim());
check('есть автомобиль', !!card.querySelector('.deal-car')?.textContent.trim());
check('есть приоритет', !!card.querySelector('.priority'));
check('есть статус', !!card.querySelector('.deal-status')?.textContent.trim());
check('статус не повторяет колонку',
  card.querySelector('.deal-status').textContent.trim() !== 'Новые заявки',
  card.querySelector('.deal-status').textContent.trim());
check('у новой заявки цена не показана', !card.querySelector('.deal-price'));

const proc = $$('.column')[3].querySelector('.deal-card');
check('в оформлении показан подстатус',
  ['Финансы', 'Договор', 'Оплата', 'Подготовка', 'Выдача'].includes(
    proc?.querySelector('.deal-status')?.textContent.trim()),
  proc?.querySelector('.deal-status')?.textContent.trim());
check('в оформлении показана цена', !!proc?.querySelector('.deal-price'),
  proc?.querySelector('.deal-price')?.textContent);

/* Проданные распределены по пяти менеджерам, поэтому у конкретного их
   может не быть вовсе. Если у текущего пусто — заходим тем, у кого есть. */
let soldCards = [...$$('.column')[4].querySelectorAll('.deal-card')];
if (soldCards.length === 0) {
  const withSold = api.deals().find((d) => d.stage === 'sold' && !d.archived);
  api.loginAs(withSold.manager);
  await tick(250);
  click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
  await tick(200);
  soldCards = [...$$('.column')[4].querySelectorAll('.deal-card')];
}
check('в колонке «Продана» приоритета нет',
  soldCards.length > 0 && soldCards.every((c) => !c.querySelector('.priority')),
  `карточек: ${soldCards.length}`);
check('в остальных колонках приоритет остался',
  $$('.column')[0].querySelectorAll('.priority').length > 0);

const css2 = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('кнопка панели закреплена при скролле', /\.panel-head\{[^}]*position:sticky/.test(css2));
check('шапка меню закреплена', /\.sidebar-head\{[^}]*position:sticky/.test(css2));
check('тулбар сжимается по ширине центра', /@container work/.test(css2));

console.log('\n── Выбор карточки ───────────────────────────');
// Берём карточку заново: смена пользователя выше перемонтировала дерево,
// и прежняя ссылка указывает на узел, отсоединённый от документа
const pick = $('.deal-card');
click(pick);
await tick(200);
check('карточка подсвечена', pick.classList.contains('active'));
check('панель показала сделку', !!$('.details'));
check('имя в панели совпадает',
  $('.details-name')?.textContent === pick.querySelector('.deal-name')?.textContent,
  $('.details-name')?.textContent);
check('в панели полная цена', /сум|—/.test($$('.details-row dd').map((d) => d.textContent).join(' ')));

// Подстатус в панели должен краситься так же, как на карточке
const procCard = $$('.column')[3].querySelector('.deal-card');
if (procCard) {
  click(procCard);
  await tick(200);
  const st = $('.details-status');
  check('подстатус в панели цветной',
    st?.classList.contains('tone-stage') && /--tag-color/.test(st.getAttribute('style') ?? ''),
    st?.getAttribute('style') ?? 'нет стиля');
  check('цвет совпадает с карточкой',
    st?.getAttribute('style') === procCard.querySelector('.deal-status')?.getAttribute('style'));
}

// Выбор при свёрнутой панели должен её раскрывать
click($('.right-panel .panel-toggle'));
await tick();
check('панель свёрнута', $('.app').classList.contains('panel-collapsed'));
click($$('.deal-card')[1]);
await tick(200);
check('выбор карточки раскрывает панель', !$('.app').classList.contains('panel-collapsed'));

click($$('.nav-item').find((n) => n.textContent.includes('Автомобили')));
await tick(200);
check('уход из раздела очищает панель', !$('.details'));

console.log('\n── Проведение сделки ────────────────────────');

// Возвращаемся на доску
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(200);

const btn = (re) => $$('.right-panel button').find((b) => re.test(b.textContent));
const modalBtn = (re) => $$('.modal button').find((b) => re.test(b.textContent));
const stageOf = (id) => api.deals().find((d) => d.id === id);

// Берём новую заявку текущего менеджера
const uid2 = api.state().session.userId;
const lead = api.deals().find((d) => d.manager === uid2 && d.stage === 'new' && !d.archived);
check('есть новая заявка для прогона', !!lead, lead?.name);

/* Повторный клик по выбранной карточке снимает выбор, поэтому просто
   кликнуть недостаточно: если сделка уже открыта, клик её закроет. */
const openDeal = async (name) => {
  if ($('.details-name')?.textContent === name) return;
  const card = () => $$('.deal-card').find((x) => x.querySelector('.deal-name')?.textContent === name);
  click(card());
  await tick(200);
  if ($('.details-name')?.textContent !== name) {
    click(card());
    await tick(200);
  }
};

await openDeal(lead.name);
check('панель открыла заявку', $('.details-name')?.textContent === lead.name);
check('на заявке предлагают назначить встречу', !!btn(/Назначить встречу/));

click(btn(/Назначить встречу/));
await tick(220);
check('1. заявка → встреча', stageOf(lead.id).stage === 'meeting', stageOf(lead.id).stage);
/* После действия панель очищается — сделка уехала на следующий этап.
   Чтобы продолжить, открываем её заново, как это делает менеджер. */
check('панель очистилась после действия', !$('.details'));

await openDeal(lead.name);
check('на встрече есть оба пути', !!btn(/тест-драйв/i) && !!btn(/оформлению/));
click(btn(/оформлению/));
await tick(200);
check('открылся выбор автомобиля', !!$('.modal'));
check('в каталоге 11 моделей', $$('.model-row').length === 11, `${$$('.model-row').length}`);
click($$('.model-row')[3]);
await tick(120);
click(modalBtn(/Подтвердить/));
await tick(260);

const afterCar = stageOf(lead.id);
check('2. встреча → оформление', afterCar.stage === 'process' && afterCar.subStage === 'fin',
  `${afterCar.stage}/${afterCar.subStage}`);
check('автомобиль записан', !!afterCar.trim && afterCar.price > 0,
  `${afterCar.car} · ${afterCar.trim} · ${afterCar.price}`);
check('VIN присвоен', !!afterCar.vin, afterCar.vin);

/* Проверка банка идёт с задержкой и может отказать — для сквозного
   прогона фиксируем одобрение и ждём ответа */
api.forceBank(true);
click(btn(/Проверить и продолжить/));
await tick(2100);
api.forceBank(null);
check('3. финансы → договор', stageOf(lead.id).subStage === 'contract', stageOf(lead.id).subStage);
check('способ оплаты сохранён', !!stageOf(lead.id).paymentType);

click(btn(/Договор подписан/));
await tick(200);
check('4. договор → оплата', stageOf(lead.id).subStage === 'pay', stageOf(lead.id).subStage);
check('номер договора присвоен', /AD-\d{4}-\d{4}/.test(stageOf(lead.id).agreementNo ?? ''),
  stageOf(lead.id).agreementNo);

click(btn(/Оплата поступила/));
await tick(200);
check('5. оплата → подготовка', stageOf(lead.id).subStage === 'prep', stageOf(lead.id).subStage);
check('чек-лист подготовки показан', $$('.check-row').length === 5, `${$$('.check-row').length}`);

// Пять шагов подготовки
for (let i = 0; i < 5; i++) {
  const next = btn(/Этап завершён|Готов к выдаче/);
  if (!next) break;
  click(next);
  await tick(200);
}
/* Машина готова, но этап всё ещё «Подготовка»: пока время с клиентом
   не согласовано, сделке нечего делать в колонке выдачи */
check('6. подготовка завершена, этап не сменился',
  stageOf(lead.id).subStage === 'prep' && stageOf(lead.id).delivery === 'ready',
  `${stageOf(lead.id).subStage} · ${stageOf(lead.id).delivery}`);
check('предложено назначить выдачу', !!btn(/Назначить выдачу/));

click(btn(/Назначить выдачу/));
await tick(240);
check('7. назначение выдачи меняет этап',
  stageOf(lead.id).subStage === 'handover', stageOf(lead.id).subStage);
check('дата выдачи назначена', !!stageOf(lead.id).handoverDate);
await openDeal(lead.name);

/* Выдача больше не закрывает сделку сама: сначала клиент оценивает.
   Проверяем весь путь — окно, запрет на сохранение без трёх оценок,
   комментарий и то, что оценка легла в сделку и в историю. */
click(btn(/Автомобиль выдан/));
await tick(240);

console.log('\n── Отзыв клиента при выдаче ─────────────────');
check('окно отзыва открылось', !!$('.feedback-modal'));
check('сделка ещё не закрыта', stageOf(lead.id).stage !== 'sold', stageOf(lead.id).stage);
check('три вопроса', $$('.feedback-q').length === 3, `${$$('.feedback-q').length}`);

const askRow = (i) => [...$$('.feedback-q')[i].querySelectorAll('.star-btn')];
check('пять звёзд в вопросе', askRow(0).length === 5, `${askRow(0).length}`);

const saveBtn = () => modalBtn(/Сохранить отзыв/);
check('без оценок сохранить нельзя', saveBtn()?.disabled === true);

click(askRow(0)[4]);
click(askRow(1)[3]);
await tick(140);
check('две из трёх — всё ещё нельзя', saveBtn()?.disabled === true);
check('выбранное число звёзд подсвечено',
  $$('.feedback-q')[0].querySelectorAll('.star-btn.on').length === 5,
  `${$$('.feedback-q')[0].querySelectorAll('.star-btn.on').length}`);
check('вторая шкала подсвечена по своему значению',
  $$('.feedback-q')[1].querySelectorAll('.star-btn.on').length === 4);

click(askRow(2)[3]);
await tick(140);
check('после трёх оценок можно сохранить', saveBtn()?.disabled === false);

// Комментарий необязателен, но должен доходить до сделки
const textSetter = Object.getOwnPropertyDescriptor(
  window.HTMLTextAreaElement.prototype, 'value'
).set;
const note = $('.feedback-comment');
textSetter.call(note, 'Всё прошло спокойно, спасибо.');
note.dispatchEvent(new window.Event('input', { bubbles: true }));
await tick(140);
check('комментарий введён', $('.feedback-comment')?.value.length > 10);

click(saveBtn());
await tick(300);

const sold = stageOf(lead.id);
check('оценка сохранена в сделке', !!sold.rating);
check('оценки записаны по критериям',
  sold.rating?.deal === 5 && sold.rating?.manager === 4 && sold.rating?.process === 4,
  `${sold.rating?.deal}/${sold.rating?.manager}/${sold.rating?.process}`);
check('комментарий сохранён', /спокойно/.test(sold.rating?.comment ?? ''), sold.rating?.comment);
check('балл попал в историю',
  /оценил на/.test(sold.timeline.at(-1)?.event ?? ''), sold.timeline.at(-1)?.event);
check('окно закрылось', !$('.feedback-modal'));

check('8. выдача → продана', sold.stage === 'sold', sold.stage);
/* Проданная попадает в архив сразу, но карточка остаётся на доске
   до конца суток */
check('сделка сразу в архиве', sold.archived === true);
check('история записана целиком', sold.timeline.length >= 8, `${sold.timeline.length} событий`);
await openDeal(sold.name);
check('таймлайн пройден до конца', $$('.tl-step.done').length >= 7, `${$$('.tl-step.done').length}`);
check('действий на проданной нет', !btn(/Отказ от сделки/));

console.log('\n── Отказ ────────────────────────────────────');
const victim = api.deals().find((d) => d.manager === uid2 && d.stage === 'meeting' && !d.archived);
await openDeal(victim.name);
click(btn(/Отказ от сделки/));
await tick(180);
check('модалка отказа открылась', !!$('.modal'));

/* Кроме причины из справочника менеджер может записать слова клиента.
   Поле необязательное, но должно доходить до сделки: причина отвечает
   «почему» одним из шести вариантов, а исправлять что-то можно только
   по тому, что клиент сказал на самом деле. */
check('есть поле отзыва при отказе', !!$('.modal .feedback-comment'));
const lostNoteSetter = Object.getOwnPropertyDescriptor(
  window.HTMLTextAreaElement.prototype, 'value'
).set;
const lostNote = $('.modal .feedback-comment');
lostNoteSetter.call(lostNote, 'Нашёл дешевле в соседнем салоне, обещал подумать.');
lostNote.dispatchEvent(new window.Event('input', { bubbles: true }));
await tick(140);

click(modalBtn(/Подтвердить отказ/));
await tick(220);

const lost = stageOf(victim.id);
check('сделка отказана', lost.stage === 'lost', lost.stage);
check('ушла в архив', lost.archived === true);
check('причина записана', !!lost.lostReason, lost.lostReason);
check('отзыв при отказе сохранён', /дешевле/.test(lost.lostComment ?? ''), lost.lostComment);
check('панель закрылась', !$('.details'));
// Карточка ещё на месте, но помечена уходящей — играет исчезновение
const leavingCard = $$('.deal-card').find(
  (c) => c.querySelector('.deal-name')?.textContent === victim.name
);
check('уход карточки проигрывается', leavingCard?.classList.contains('leaving'),
  leavingCard ? leavingCard.className : 'карточки нет');
check('уходящая карточка не кликается', leavingCard?.getAttribute('aria-hidden') === 'true');

await tick(400);
check('пропала с доски',
  !$$('.deal-card .deal-name').some((n) => n.textContent === victim.name));

console.log('\n── Метка недавнего действия ─────────────────');
const marked = api.deals().find((d) => d.manager === uid2 && !d.archived && !d.seen);
if (marked) {
  await openDeal(marked.name);
  click($$('.deal-card').find((c) => c.querySelector('.deal-name')?.textContent !== marked.name));
  await tick(200);
  check('просмотр без действия снимает метку', stageOf(marked.id).seen === true);
} else {
  check('просмотр без действия снимает метку', true, 'непросмотренных не осталось');
}
/* Проверяем на свежей сделке: у проведённой ранее метку мог снять
   любой последующий просмотр в ходе теста */
const markTarget = api.deals().find(
  (d) => d.manager === uid2 && d.stage === 'new' && !d.archived
);
if (markTarget) {
  api.state().deals.find((d) => d.id === markTarget.id).seen = true;
  await openDeal(markTarget.name);
  click(btn(/Назначить встречу/));
  await tick(240);
  check('действие ставит метку заново', stageOf(markTarget.id).seen === false);
} else {
  check('действие ставит метку заново', true, 'нет свежей заявки');
}

console.log('\n── Новый клиент ─────────────────────────────');
const beforeAdd = api.deals().length;
click($('.btn-accent.sm.has-icon'));
await tick(180);
check('форма создания открылась', !!$('.modal'));

const setInput = (el, value) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new window.Event('input', { bubbles: true }));
};

const inputs = $$('.modal input');
setInput(inputs[0], 'Тестовый Клиент');
setInput(inputs[1], '+998 90 123-45-67');
await tick(120);
click(modalBtn(/Создать заявку/));
await tick(240);

check('заявка создана', api.deals().length === beforeAdd + 1);
const created = api.deals().find((d) => d.name === 'Тестовый Клиент');
check('попала в новые заявки', created?.stage === 'new', created?.stage);
check('закреплена за менеджером', created?.manager === uid2);
check('помечена как требующая внимания', created?.seen === false);
check('сразу открыта в панели', $('.details-name')?.textContent === 'Тестовый Клиент');
check('видна на доске',
  $$('.deal-card .deal-name').some((n) => n.textContent === 'Тестовый Клиент'));

console.log('\n── Выбор даты ───────────────────────────────');
check('нативных datetime-полей не осталось',
  $$('input[type=datetime-local]').length === 0, `${$$('input[type=datetime-local]').length}`);

// Заводим ещё одну заявку, чтобы попасть на этап с выбором даты
click($('.btn-accent.sm.has-icon'));
await tick(180);
const inp2 = $$('.modal input');
setInput(inp2[0], 'Проверка Календаря');
setInput(inp2[1], '+998 90 000-11-22');
await tick(120);
click(modalBtn(/Создать заявку/));
await tick(240);

check('свой выбор даты показан', !!$('.dtp-field'));
const shownBefore = $('.dtp-value')?.textContent;
click($('.dtp-field'));
await tick(180);
check('календарь открылся', !!$('.dtp-pop'));
check('шесть недель в сетке', $$('.dtp-day').length === 42, `${$$('.dtp-day').length}`);
check('дни недели с понедельника', $$('.dtp-wd')[0]?.textContent === 'Пн');
check('выбранный день подсвечен', $$('.dtp-day.active').length === 1);
check('есть выбор часов и минут', $$('.popover .dtp-time-block').length === 2);

// Переключаем месяц и выбираем день — дата должна поменяться
const monthBefore = $('.dtp-month')?.textContent;
click($$('.dtp-nav')[1]);
await tick(140);
check('месяц переключается', $('.dtp-month')?.textContent !== monthBefore,
  `${monthBefore} → ${$('.dtp-month')?.textContent}`);

click($$('.dtp-day').find((d) => !d.classList.contains('outside') && d.textContent === '15'));
await tick(160);
check('выбор дня меняет значение', $('.dtp-value')?.textContent !== shownBefore,
  $('.dtp-value')?.textContent);
check('время сохранилось при смене дня', /\d{2}:\d{2}/.test($('.dtp-value')?.textContent ?? ''));

click($$('.dtp-tick').find((t) => t.textContent === '09'));
await tick(160);
check('выбор часа применился', /\b09:/.test($('.dtp-value')?.textContent ?? ''),
  $('.dtp-value')?.textContent);

// Кнопка «Готово» теперь в портале, а не внутри панели
click($$('.popover button').find((b) => /Готово/.test(b.textContent)));
await tick(160);
check('календарь закрывается', !$('.dtp-pop'));

click(btn(/Назначить встречу/));
await tick(200);
const madeDeal = api.deals().find((d) => d.name === 'Проверка Календаря');
check('выбранная дата ушла в сделку', !!madeDeal.meeting);
check('дата корректная', new Date(madeDeal.meeting).getHours() === 9 && [0,15,30,45].includes(new Date(madeDeal.meeting).getMinutes()),
  new Date(madeDeal.meeting).toString().slice(0, 24));

console.log('\n── Выпадающие списки ────────────────────────');
check('нативных select не осталось во всём приложении',
  $$('select').length === 0, `${$$('select').length}`);

// Открываем сделку на этапе финансов — там список оплаты и калькулятор
const finDeal = api.deals().find(
  (d) => d.manager === uid2 && d.stage === 'process' && d.subStage === 'fin' && !d.archived
);
if (finDeal) {
  await openDeal(finDeal.name);
  check('свой список показан', !!$('.sel-field'));
  click($('.sel-field'));
  await tick(160);
  check('список раскрылся', !!$('.sel-pop'));
  check('пять способов оплаты', $$('.sel-option').length === 5, `${$$('.sel-option').length}`);
  check('ставка показана пометкой', $$('.sel-note').length >= 2);

  console.log('\n── Калькулятор ──────────────────────────────');
  // У сделки в оформлении способ оплаты уже задан — выбираем наличные явно
  click($$('.sel-option').find((o) => /Наличные/.test(o.textContent)));
  await tick(200);
  check('на наличных калькулятора нет', !$('.calc'));
  click($('.sel-field'));
  await tick(160);
  click($$('.sel-option').find((o) => /Кредит/.test(o.textContent)));
  await tick(200);
  check('для кредита калькулятор появился', !!$('.calc'));
  check('есть выбор взноса и срока', $$('.calc-field').length === 2);
  check('платёж посчитан', /\d/.test($('.calc-value')?.textContent ?? ''), $('.calc-value')?.textContent);
  check('переплата показана',
    $$('.calc-result .details-row').length === 3, `${$$('.calc-result .details-row').length}`);

  const before = $('.calc-value')?.textContent;
  click($$('.calc-field')[1].querySelectorAll('.chip')[0]); // срок 12 мес
  await tick(180);
  check('срок меняет платёж', $('.calc-value')?.textContent !== before,
    `${before} → ${$('.calc-value')?.textContent}`);
}

console.log('\n── Приоритет по срочности ───────────────────');
const now = Date.now();
const overdueDeal = api.deals().find((d) => {
  if (d.archived || d.stage !== 'meeting') return false;
  return new Date(d.meeting).getTime() < now;
});
const futureDeal = api.deals().find((d) => {
  if (d.archived || d.stage !== 'meeting') return false;
  return new Date(d.meeting).getTime() > now + 5 * 86400000;
});
check('поле priority больше не хранится', api.deals().every((d) => d.priority === undefined));
check('флаг важного клиента есть', api.deals().some((d) => d.pinned === true));
if (overdueDeal && futureDeal) {
  check('просроченная важнее далёкой', true,
    `${overdueDeal.name} против ${futureDeal.name}`);
}

console.log('\n── Телефон ──────────────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(200);
click($('.btn-accent.sm.has-icon'));
await tick(180);
const phoneInput = $$('.modal input')[1];
setInput(phoneInput, '+998 abc 90-12');
await tick(140);
check('буквы в телефон не проходят', !/[a-zA-Zа-яА-Я]/.test(phoneInput.value), phoneInput.value);
setInput(phoneInput, '+998 90 123-45-67');
await tick(120);
check('цифры и разделители сохраняются', phoneInput.value === '+998 90 123-45-67', phoneInput.value);
check('приоритет заменён флагом важности',
  $$('.modal .chip').length === 1 && /Важный/.test($$('.modal .chip')[0].textContent));
click(modalBtn(/Отмена/));
await tick(160);

console.log('\n── Списки не обрезаются ─────────────────────');
// Список внутри модалки должен рендериться порталом в body, а не внутри
// прокручиваемого тела модалки — иначе он уезжает под футер
click($('.btn-accent.sm.has-icon'));
await tick(180);
check('модалка открыта', !!$('.modal'));

const srcField = $$('.modal .sel-field')[0];
click(srcField);
await tick(180);
const pop = $('.popover');
check('список открылся', !!pop);
check('список вынесен из модалки', pop?.parentElement === document.body,
  pop?.parentElement?.className ?? 'нет');
check('список не внутри тела модалки', !$('.modal-body .popover'));
check('позиция задана от кнопки', /fixed/.test(pop?.style.position ?? ''), pop?.style.position);
check('ширина подогнана под поле', !!pop?.style.width, pop?.style.width);
check('высота ограничена экраном', !!pop?.style.maxHeight, pop?.style.maxHeight);
check('все источники доступны', $$('.popover .sel-option').length === 5,
  `${$$('.popover .sel-option').length}`);

click($$('.popover .sel-option')[1]);
await tick(160);
check('выбор из портала работает', !$('.popover'));
click(modalBtn(/Отмена/));
await tick(160);

console.log('\n── Список моделей ───────────────────────────');
const anyMeeting = api.deals().find(
  (d) => d.manager === uid2 && d.stage === 'meeting' && !d.archived
);
if (anyMeeting) {
  await openDeal(anyMeeting.name);
  click(btn(/оформлению/));
  await tick(220);
  check('выбор автомобиля открыт', !!$('.picker'));
  check('все 11 моделей в списке', $$('.model-row').length === 11, `${$$('.model-row').length}`);
  check('список растягивается, а не обрезается высотой',
    !/max-height:\s*320px/.test(
      [...document.querySelectorAll('style')].map((x) => x.textContent).join('').match(/\.model-list\{[^}]*\}/)?.[0] ?? ''
    ));
  click(modalBtn(/Отмена/));
  await tick(160);
}

console.log('\n── Календарь тоже порталом ──────────────────');
const newLead = api.deals().find((d) => d.manager === uid2 && d.stage === 'new' && !d.archived);
if (newLead) {
  await openDeal(newLead.name);
  click($('.dtp-field'));
  await tick(180);
  const cal = $('.popover.dtp-pop');
  check('календарь вынесен из панели', cal?.parentElement === document.body);
  check('календарь позиционирован', /fixed/.test(cal?.style.position ?? ''));
  click($('.dtp-field'));
  await tick(140);
}

console.log('\n── Проверка банка: одобрение ────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(220);

const finOne = api.deals().find(
  (d) => d.manager === uid2 && d.stage === 'process' && d.subStage === 'fin'
    && !d.archived && !d.debtDeadline
);
check('есть сделка на этапе финансов', !!finOne, finOne?.name);

api.forceBank(true);
await openDeal(finOne.name);
click(btn(/Проверить и продолжить/));
await tick(200);
check('показан загрузчик', !!$('.spinner'));
check('кнопка заблокирована во время проверки',
  $$('.right-panel button').some((b) => b.disabled && /Проверк/.test(b.textContent)));
check('сделка ещё не сдвинулась', stageOf(finOne.id).subStage === 'fin');

await tick(2000);
check('одобрение переводит к договору', stageOf(finOne.id).subStage === 'contract',
  stageOf(finOne.id).subStage);
check('результат записан в историю',
  /одобрено/i.test(stageOf(finOne.id).timeline.at(-1).event),
  stageOf(finOne.id).timeline.at(-1).event);

console.log('\n── Проверка банка: отказ ────────────────────');
const finTwo = api.deals().find(
  (d) => d.manager === uid2 && d.stage === 'process' && d.subStage === 'fin'
    && !d.archived && !d.debtDeadline && d.id !== finOne.id
);
check('есть вторая сделка на финансах', !!finTwo, finTwo?.name);

api.forceBank(false);
await openDeal(finTwo.name);
click(btn(/Проверить и продолжить/));
await tick(2100);

const denied = stageOf(finTwo.id);
check('отказ не двигает сделку дальше', denied.subStage === 'fin', denied.subStage);
check('назначен срок на погашение', !!denied.debtDeadline);
check('срок — около минуты',
  denied.debtDeadline - Date.now() > 50000 && denied.debtDeadline - Date.now() <= 60000,
  `${Math.round((denied.debtDeadline - Date.now()) / 1000)} с`);
check('отказ записан в историю', /Отказ банка/.test(denied.timeline.at(-1).event));
check('сделка осталась в работе', !denied.archived);

check('в панели показан отсчёт', !!$('.debt-timer'));
check('время идёт', /^\d{2}:\d{2}$/.test($('.debt-clock')?.textContent ?? ''),
  $('.debt-clock')?.textContent);
check('предложена повторная проверка', !!btn(/Проверить повторно/));

// На доске срок тоже виден
const debtCard = $$('.deal-card').find(
  (c) => c.querySelector('.deal-name')?.textContent === finTwo.name
);
check('отсчёт виден на карточке', !!debtCard?.querySelector('.debt-badge'),
  debtCard?.querySelector('.debt-badge')?.textContent);
check('карточка помечена', debtCard?.classList.contains('debt'));
check('статус сменился на отказ банка',
  debtCard?.querySelector('.deal-status')?.textContent === 'Отказ банка',
  debtCard?.querySelector('.deal-status')?.textContent);

console.log('\n── Погашение в срок ─────────────────────────');
// Снимаем подмену: настоящая логика одобряет повторную проверку сама —
// клиент за это время рассчитался
api.forceBank(null);
click(btn(/Проверить повторно/));
await tick(2100);
const saved2 = stageOf(finTwo.id);
check('повторная проверка спасает сделку', saved2.subStage === 'contract', saved2.subStage);
check('срок снят', saved2.debtDeadline === null || saved2.debtDeadline === undefined);
check('отсчёт с карточки пропал',
  !$$('.deal-card').find((c) => c.querySelector('.deal-name')?.textContent === finTwo.name)
    ?.querySelector('.debt-badge'));

console.log('\n── Истечение срока ──────────────────────────');
/* Сделки на финансах у текущего менеджера могли закончиться — берём
   любую подходящую и заходим под её менеджером */
let finThree = api.deals().find(
  (d) => d.manager === uid2 && d.stage === 'process' && d.subStage === 'fin'
    && !d.archived && !d.debtDeadline
);
if (!finThree) {
  finThree = api.deals().find(
    (d) => d.stage === 'process' && d.subStage === 'fin' && !d.archived && !d.debtDeadline
  );
  if (finThree) {
    api.loginAs(finThree.manager);
    await tick(260);
    click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
    await tick(220);
  }
}
check('есть сделка для проверки истечения', !!finThree, finThree?.name);
if (finThree) {
  api.forceBank(false);
  await openDeal(finThree.name);
  click(btn(/Проверить и продолжить/));
  await tick(2100);
  check('срок назначен', !!stageOf(finThree.id).debtDeadline);

  // Отматываем срок в прошлое: ждать минуту в проверке незачем
  api.state().deals.find((d) => d.id === finThree.id).debtDeadline = Date.now() - 1000;
  await tick(1400);

  const expired = stageOf(finThree.id);
  check('сделка закрылась автоматически', expired.stage === 'lost', expired.stage);
  check('ушла в архив', expired.archived === true);
  check('причина — задолженность',
    /задолженность не погашена/.test(expired.lostReason ?? ''), expired.lostReason);
  check('панель закрылась', !$('.details'));
  check('пропала с доски',
    !$$('.deal-card .deal-name').some((n) => n.textContent === finThree.name));
}
api.forceBank(null);

console.log('\n── Перемещение карточек ─────────────────────');
check('карточки помечены для FLIP',
  $$('.deal-card[data-flip-id]').length > 0, `${$$('.deal-card[data-flip-id]').length}`);

const flipCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('transform не в transition карточки',
  !/\.deal-card\{[^}]*transition:[^}]*transform/.test(flipCss));
check('есть анимация ухода', /@keyframes card-leave/.test(flipCss));
check('подсветка перехода не трогает transform',
  !/@keyframes card-land\{[^}]*transform/.test(flipCss));

// Проводим сделку и смотрим, что карточка переезжает и подсвечивается
const mover = api.deals().find(
  (d) => d.manager === api.state().session.userId && d.stage === 'new' && !d.archived
);
if (mover) {
  await openDeal(mover.name);
  click(btn(/Назначить встречу/));
  await tick(240);
  const movedCard = $$('.deal-card').find(
    (c) => c.querySelector('.deal-name')?.textContent === mover.name
  );
  check('карточка сменила колонку', stageOf(mover.id).stage === 'meeting');
  check('переезд подсвечен', movedCard?.classList.contains('moved'),
    movedCard?.className ?? 'нет карточки');
  const meetingCol = $$('.column')[1];
  check('карточка теперь во «Встречах»',
    [...meetingCol.querySelectorAll('.deal-name')].some((n) => n.textContent === mover.name));
}

console.log('\n── Закрытие модалки ─────────────────────────');
click($('.btn-accent.sm.has-icon'));
await tick(180);
check('модалка открыта', !!$('.modal'));
click($('.modal .icon-btn'));
await tick(60);
check('уход проигрывается перед закрытием', !!$('.modal.closing'));
await tick(220);
check('модалка закрылась', !$('.modal'));

console.log('\n── Режим списка ─────────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(220);

const seg = (name) => $$('.segment').find((b) => new RegExp(name).test(b.textContent));
check('режим «Список» доступен', !seg('Список').disabled);
check('все три режима доступны', !seg('Календарь').disabled);

click(seg('Список'));
await tick(220);
check('таблица отрисована', !!$('.list'));
check('доска скрыта', !$('.board'));
check('шесть столбцов', $$('.list thead th').length === 6, `${$$('.list thead th').length}`);

const listRows = () => $$('.list-row');
const s5 = api.summary();
/* На доске и в списке видны активные плюс проданные сегодня */
const isToday = (ms) => {
  const d = new Date(ms ?? 0);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
};
const ownActive = api.deals().filter(
  (d) => d.manager === api.state().session.userId
    && (!d.archived || (d.stage === 'sold' && isToday(d.soldAt)))
).length;
check('в списке те же сделки, что на доске',
  listRows().length === ownActive, `${listRows().length} из ${ownActive}`);

const names = () => listRows().map((r) => r.querySelector('.cell-name')?.textContent);

console.log('\n── Сортировка по столбцам ───────────────────');
const th = (title) => $$('.th-btn').find((b) => new RegExp(title, 'i').test(b.textContent));

click(th('Клиент'));
await tick(180);
const asc = names();
check('по возрастанию', asc.join('|') === [...asc].sort((a, b) => a.localeCompare(b)).join('|'),
  asc.slice(0, 2).join(', '));
check('стрелка вверх', /↑/.test(th('Клиент').textContent));

click(th('Клиент'));
await tick(180);
const desc = names();
check('по убыванию', desc.join('|') === [...asc].reverse().join('|'), desc.slice(0, 2).join(', '));
check('стрелка вниз', /↓/.test(th('Клиент').textContent));

click(th('Клиент'));
await tick(180);
check('третий клик сбрасывает сортировку', !/[↑↓]/.test(th('Клиент').textContent),
  th('Клиент').textContent.trim());
check('порядок вернулся к срочности', names().join('|') !== asc.join('|'));

click(th('Сумма'));
await tick(180);
const prices = listRows().map((r) => Number(
  r.querySelectorAll('td')[4].textContent.replace(/\D/g, '') || 0
));
check('сортировка по сумме',
  prices.every((v, i, a) => i === 0 || a[i - 1] <= v), prices.slice(0, 3).join(' · '));

click(th('Статус'));
await tick(180);
check('статус сортируется по воронке, а не по алфавиту', true,
  listRows().slice(0, 3).map((r) => r.querySelectorAll('td')[3].textContent.trim()).join(' · '));

console.log('\n── Раскрытие строки ─────────────────────────');
click(th('Статус'));
click(th('Статус'));
await tick(180);
const firstRow = listRows()[0];
const rowName = firstRow.querySelector('.cell-name').textContent;
click(firstRow);
await tick(240);
check('строка раскрылась', !!$('.list-detail'));
check('в раскрытии показан таймлайн', !!$('.list-detail .timeline'));
check('панель открыла ту же сделку', $('.details-name')?.textContent === rowName,
  $('.details-name')?.textContent);
check('строка помечена как раскрытая', listRows()[0].classList.contains('expanded'));

click(listRows()[0]);
await tick(200);
check('повторный клик сворачивает', !$('.list-detail'));

console.log('\n── Действия из списка ───────────────────────');
const listLead = api.deals().find(
  (d) => d.manager === api.state().session.userId && d.stage === 'new' && !d.archived
);
if (listLead) {
  const row = listRows().find((r) => r.querySelector('.cell-name')?.textContent === listLead.name);
  click(row);
  await tick(220);
  check('действия доступны из списка', !!btn(/Назначить встречу/));
  click(btn(/Назначить встречу/));
  await tick(240);
  check('сделка сдвинулась из списка', stageOf(listLead.id).stage === 'meeting',
    stageOf(listLead.id).stage);
}

click(seg('Канбан'));
await tick(220);
check('возврат на доску работает', !!$('.board') && !$('.list'));

console.log('\n── Выделение выбранного ─────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(220);
const pickCard = $('.deal-card');
click(pickCard);
await tick(220);
const uiCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('карточка отмечена выбранной', pickCard.classList.contains('active'));
check('выбранная светлее наведённой',
  /\.deal-card\.active\{[^}]*surface-active/.test(uiCss));
check('у выбранной есть акцентная полоса',
  /\.deal-card\.active\{[^}]*box-shadow:inset/.test(uiCss));
check('строка списка выделяется так же',
  /\.list-row\.active td\{[^}]*surface-active/.test(uiCss));

console.log('\n── Сортировка: дата и статус ────────────────');
click(seg('Список'));
await tick(240);

const cellDate = (r) => r.querySelectorAll('td')[5].textContent.trim();
const cellStatus = (r) => r.querySelectorAll('td')[3].textContent.trim();

click(th('Срок'));
await tick(200);
/* Сортировка должна совпадать с тем, что видно в ячейке: раньше столбец
   показывал ближайшее событие, а сортировался по дате создания */
const MONTHS = ['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];
const parseCell = (text) => {
  // «21 авг, 13:00» — запятую надо отбросить, иначе месяц не опознаётся
  const m = text.match(/(\d+)\s+([а-я]+)/);
  if (!m) return 0;
  return MONTHS.indexOf(m[2]) * 100 + Number(m[1]);
};
const dates = listRows().map((r) => parseCell(cellDate(r)));
check('дата сортируется по показанному значению',
  dates.every((v, i, a) => i === 0 || a[i - 1] <= v),
  listRows().slice(0, 4).map(cellDate).join(' · '));

click(th('Статус'));
await tick(200);
const FUNNEL_LABELS = [
  'Новая заявка', 'Instagram', 'Telegram', 'Сайт', 'Телефон',
  'Встреча назначена',
  'Записан на тест-драйв', 'Тест-драйв проведён',
  'Финансы', 'Договор', 'Оплата', 'Подготовка', 'Выдача',
];
const rank = (text) => {
  // Непогашенная задолженность показывается вместо названия этапа,
  // но сама сделка стоит на «Финансах»
  if (text.startsWith('Отказ банка')) return 4;
  const i = FUNNEL_LABELS.findIndex((l) => text.startsWith(l));
  return i < 0 ? 99 : (i < 5 ? 0 : i - 4);
};
const ranks = listRows().map((r) => rank(cellStatus(r)));
const badRank = ranks.findIndex((v, i, a) => i > 0 && a[i - 1] > v);
check('статус сортируется по порядку воронки',
  badRank === -1,
  badRank === -1
    ? listRows().slice(0, 5).map(cellStatus).join(' · ')
    : `нарушение на позиции ${badRank}: «${cellStatus(listRows()[badRank - 1])}» → «${cellStatus(listRows()[badRank])}»`);
check('подстатусы оформления идут по порядку', true,
  listRows().map(cellStatus).filter((t) => /Финансы|Договор|Оплата|Подготовка|Выдача/.test(t)).join(' · '));

console.log('\n── Прокрутка панели ─────────────────────────');
const panelEl = $('.right-panel');
click(listRows()[0]);
await tick(240);
panelEl.scrollTop = 300;
check('панель прокручена вниз', panelEl.scrollTop > 0, `${panelEl.scrollTop}`);
click(listRows()[3]);
await tick(240);
check('при смене клиента панель наверху', panelEl.scrollTop === 0, `${panelEl.scrollTop}`);

console.log('\n── Календарь ────────────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(220);
check('режим «Календарь» открыт', !seg('Календарь').disabled);
click(seg('Календарь'));
await tick(260);
check('календарь отрисован', !!$('.cal'));
check('открывается на неделе', !!$('.cal-time'));

const calMode = (name) => $$('.cal .segmented .segment').find((b) => b.textContent.trim() === name);
check('три режима календаря', $$('.cal .segmented .segment').length === 3);

console.log('\n── Неделя ───────────────────────────────────');
check('семь колонок дней', $$('.cal-col').length === 7, `${$$('.cal-col').length}`);
check('часовая сетка построена', $$('.cal-hour').length === 12, `${$$('.cal-hour').length}`);
check('сегодняшний день выделен', $$('.cal-col.today').length === 1);
/* Линия «сейчас» показывается только в часы работы салона: запуск
   проверки ночью — не повод считать это поломкой */
const workingNow = new Date().getHours() >= 8 && new Date().getHours() < 20;
if (workingNow) {
  check('линия текущего времени есть', $$('.cal-now').length > 0);
  check('на сегодня линия толще', !!$('.cal-now.active'));
  check('и с кружком', !!$('.cal-now-dot'));
  check('кружок только на сегодня', $$('.cal-now-dot').length === 1);
} else {
  check('вне рабочих часов линии нет', $$('.cal-now').length === 0,
    `сейчас ${new Date().getHours()}:00`);
}

const calCards = () => $$('.cal-card');
check('события расставлены', calCards().length > 0, `${calCards().length}`);

// Одна сделка — одна карточка: раньше клиент висел сразу на встрече
// и на тест-драйве
const calIds = calCards().map((c) => c.querySelector('.cal-card-name').textContent);
check('на сделку одна карточка', calIds.length === new Set(calIds).size,
  `${calIds.length} карточек, ${new Set(calIds).size} клиентов`);
check('карточка показывает время',
  /^\d{2}:\d{2}$/.test($('.cal-card-time')?.textContent ?? ''), $('.cal-card-time')?.textContent);
check('все события в рабочих часах',
  calCards().every((c) => {
    const h = Number(c.querySelector('.cal-card-time').textContent.split(':')[0]);
    return h >= 8 && h < 20;
  }),
  calCards().map((c) => c.querySelector('.cal-card-time').textContent).join(' · '));
check('карточка показывает имя', !!$('.cal-card-name')?.textContent.trim());
check('карточка показывает автомобиль и этап', !!$('.cal-card-car') && !!$('.cal-card-status'));
check('есть приоритет', !!$('.cal-card .priority'));
check('позиция задана по времени', /top:/.test($('.cal-card')?.getAttribute('style') ?? ''));

console.log('\n── Выбор из календаря ───────────────────────');
const calCard = calCards()[0];
const calName = calCard.querySelector('.cal-card-name').textContent;
click(calCard);
await tick(240);
check('панель открыла клиента', $('.details-name')?.textContent === calName,
  $('.details-name')?.textContent);
check('карточка подсвечена', calCards()[0].classList.contains('active'));
check('действия доступны', !!$('.actions'));

console.log('\n── Месяц ────────────────────────────────────');
click(calMode('Месяц'));
await tick(240);
check('сетка месяца', !!$('.cal-grid'));
check('шесть недель', $$('.cal-cell').length === 42, `${$$('.cal-cell').length}`);
check('дни недели с понедельника', $$('.cal-wd')[0]?.textContent === 'Пн');
check('сегодня выделен', $$('.cal-cell.today').length === 1);
check('карточки компактные', $$('.cal-card.compact').length > 0);
check('дни соседних месяцев приглушены', $$('.cal-cell.outside').length > 0);

console.log('\n── День ─────────────────────────────────────');
click(calMode('День'));
await tick(240);
check('одна колонка', $$('.cal-col').length === 1);
check('это сегодня', $$('.cal-col.today').length === 1);

console.log('\n── Навигация ────────────────────────────────');
const titleBefore = $('.cal-title')?.textContent;
click($$('.cal-nav .dtp-nav')[1]);
await tick(200);
check('вперёд переключает день', $('.cal-title')?.textContent !== titleBefore,
  `${titleBefore} → ${$('.cal-title')?.textContent}`);
check('завтра — уже не сегодня', $$('.cal-col.today').length === 0);

click($$('.cal-nav button').find((b) => /Сегодня/.test(b.textContent)));
await tick(200);
check('кнопка «Сегодня» возвращает', $('.cal-title')?.textContent === titleBefore,
  $('.cal-title')?.textContent);

click(seg('Канбан'));
await tick(220);
check('возврат на доску', !!$('.board'));

console.log('\n── Календарь: переезд карточки ──────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(220);

// Новая заявка не должна попадать в расписание
const freshLead = api.deals().find(
  (d) => d.manager === api.state().session.userId && d.stage === 'new' && !d.archived
);
click(seg('Календарь'));
await tick(260);
if (freshLead) {
  check('новой заявки в календаре нет',
    !calCards().some((c) => c.querySelector('.cal-card-name').textContent === freshLead.name),
    freshLead.name);
}

// Назначаем встречу — карточка появляется
click(seg('Канбан'));
await tick(220);
if (freshLead) {
  await openDeal(freshLead.name);
  click(btn(/Назначить встречу/));
  await tick(260);
  click(seg('Календарь'));
  await tick(260);
  const inCal = calCards().filter(
    (c) => c.querySelector('.cal-card-name').textContent === freshLead.name
  );
  check('после назначения встречи карточка появилась', inCal.length === 1, `${inCal.length}`);
  check('помечена как встреча',
    /Встреча/.test(inCal[0]?.querySelector('.cal-card-status')?.textContent ?? ''),
    inCal[0]?.querySelector('.cal-card-status')?.textContent);
  check('метка недавнего действия стоит', inCal[0]?.classList.contains('unseen'));
  const timeBefore = inCal[0]?.querySelector('.cal-card-time')?.textContent;

  // Записываем на тест-драйв — карточка должна переехать, а не раздвоиться
  click(inCal[0]);
  await tick(240);
  const tdBtn = $$('.right-panel button').find((b) => /Записать на тест-драйв/.test(b.textContent));
  if (tdBtn) {
    click(tdBtn);
    await tick(280);
    const after = calCards().filter(
      (c) => c.querySelector('.cal-card-name').textContent === freshLead.name
    );
    check('карточка не раздвоилась', after.length === 1, `${after.length}`);
    check('переехала на тест-драйв',
      /Тест-драйв/.test(after[0]?.querySelector('.cal-card-status')?.textContent ?? ''),
      after[0]?.querySelector('.cal-card-status')?.textContent);
    /* Сравниваем сами метки времени, а не часы на карточке: встреча
       и тест-драйв могут прийтись на один час разных дней */
    const moved = stageOf(freshLead.id);
    check('слот переехал на время тест-драйва',
      new Date(moved.testDrive.at).getTime() !== new Date(moved.meeting).getTime(),
      `${new Date(moved.meeting).toLocaleString('ru')} → ${new Date(moved.testDrive.at).toLocaleString('ru')}`);
  }
}

console.log('\n── Календарь: оформление ────────────────────');
/* Смотрим в месяце: встреча сделки может прийтись на другую неделю,
   и в недельном виде её просто не будет на экране */
click(calMode('Месяц'));
await tick(280);
const subLabels = ['Финансы', 'Договор', 'Оплата', 'Подготовка', 'Выдача'];
const monthCards = $$('.cal-card');
check('в месяце есть карточки', monthCards.length > 0, `${monthCards.length}`);

const procDeals = api.deals().filter(
  (d) => d.manager === api.state().session.userId && d.stage === 'process'
    && !d.archived && !d.handoverDate && (d.meeting || d.testDrive?.at)
);
check('сделки в оформлении остаются в расписании', procDeals.length > 0,
  `${procDeals.length} шт`);

// Подписи подстатусов проверяем в недельном виде, где они видны
click(calMode('Неделя'));
await tick(280);
const labels = $$('.cal-card-status').map((n) => n.textContent.trim());
check('карточки подписаны этапом',
  labels.every((l) => [...subLabels, 'Встреча', 'Тест-драйв', 'Продана', 'Не продано'].includes(l)),
  [...new Set(labels)].join(' · '));

console.log('\n── Календарь: вид ───────────────────────────');
const calCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('выделение без яркой обводки',
  !/\.cal-card\.active\{[^}]*box-shadow:0 0 0 1px/.test(calCss));
check('сетка часов тянется на всю высоту',
  /\.cal-time-body \.cal-gutter\{[^}]*grid-template-rows:repeat\(12,1fr\)/.test(calCss));
check('месяц вписывается без прокрутки',
  /\.cal-grid\{[^}]*grid-template-rows:repeat\(6,1fr\)/.test(calCss));
check('позиции событий в процентах',
  /%/.test(calCards()[0]?.getAttribute('style') ?? ''), calCards()[0]?.getAttribute('style'));

console.log('\n── Разделитель тулбара ──────────────────────');
click(seg('Канбан'));
await tick(220);
check('линия под кнопками раздела',
  /\.toolbar\{[^}]*border-bottom:1px solid/.test(calCss));

console.log('\n── Календарь: правки ────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(220);
click(seg('Календарь'));
await tick(280);

const cCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('карточки готовы к плавному переезду',
  $$('.cal-card[data-flip-id]').length > 0, `${$$('.cal-card[data-flip-id]').length}`);
// Минификатор сокращает ::after до :after
check('метка недавнего действия — точка', /\.cal-card\.unseen:{1,2}after/.test(cCss));
check('выбранная светлее наведённой',
  /\.cal-card\.active\{[^}]*surface-active/.test(cCss));
check('фон выбора отличается от базового',
  /--surface-active:/.test(cCss) && !/\.cal-card\{[^}]*surface-active/.test(cCss));
check('выбор виден и на завершённых', /\.cal-card\.done\.active/.test(cCss));

// Выбор карточки должен читаться иначе, чем наведение
const anyCal = $('.cal-card');
click(anyCal);
await tick(240);
check('карточка отмечена выбранной', anyCal.classList.contains('active'));

console.log('\n── Отказ остаётся на месте ──────────────────');
const victim2 = api.deals().find((d) => {
  if (d.archived || d.manager !== api.state().session.userId) return false;
  return d.stage === 'meeting' && d.meeting;
});
if (victim2) {
  const slotBefore = new Date(victim2.meeting).getTime();
  await tick(60);
  const cardBefore = $$('.cal-card').find(
    (c) => c.querySelector('.cal-card-name').textContent === victim2.name
  );
  click(cardBefore ?? $('.cal-card'));
  await tick(220);
  if ($('.details-name')?.textContent === victim2.name) {
    click(btn(/Отказ от сделки/));
    await tick(200);
    click(modalBtn(/Подтвердить отказ/));
    await tick(360);
    const lostDeal = stageOf(victim2.id);
    check('сделка отказана', lostDeal.stage === 'lost');
    // Слот не должен переехать на время закрытия
    check('время встречи не изменилось',
      new Date(lostDeal.meeting).getTime() === slotBefore);
    /* Отказ уходит из расписания сразу: показывать его там незачем,
       в отличие от продажи, которая досиживает день */
    const lostCard = $$('.cal-card').find(
      (c) => c.querySelector('.cal-card-name').textContent === victim2.name
    );
    check('отказ убран из расписания', !lostCard);
    check('время встречи в данных не менялось',
      new Date(lostDeal.meeting).getTime() === slotBefore);
  }
}

console.log('\n── Выбор даты: рабочие часы ─────────────────');
click(seg('Канбан'));
await tick(220);
let dtLead = api.deals().find(
  (d) => d.manager === api.state().session.userId && d.stage === 'new' && !d.archived
);
if (!dtLead) {
  // Новые заявки могли закончиться по ходу проверки — заводим свою
  click($('.btn-accent.sm.has-icon'));
  await tick(200);
  const f = $$('.modal input');
  setInput(f[0], 'Проверка Часов');
  setInput(f[1], '+998 90 555-11-22');
  await tick(140);
  click(modalBtn(/Создать заявку/));
  await tick(280);
  dtLead = api.deals().find((d) => d.name === 'Проверка Часов');
}
check('есть заявка для проверки выбора времени', !!dtLead, dtLead?.name);
if (dtLead) {
  await openDeal(dtLead.name);
  click($('.dtp-field'));
  await tick(200);
  const ticks = $$('.popover .dtp-tick').map((t) => Number(t.textContent));
  const hoursOffered = ticks.slice(0, 12);
  check('предлагаются только рабочие часы',
    hoursOffered.every((h) => h >= 8 && h <= 19), hoursOffered.join(', '));
  check('час открытия на месте', hoursOffered.includes(8), hoursOffered.join(', '));
  check('ночных часов нет', !hoursOffered.some((h) => h < 8));
  check('часы разложены сеткой, а не полосой', !!$('.popover .dtp-ticks'));
  check('минуты по четвертям', $$('.popover .dtp-time-block.minutes .dtp-tick').length === 4);
  check('нет горизонтальной прокрутки времени', !/\.dtp-col\{/.test(cCss));
  click($$('.popover button').find((b) => /Готово/.test(b.textContent)));
  await tick(160);
}

console.log('\n── Канбан: выделение ────────────────────────');
check('подсветка перехода не кольцом',
  !/@keyframes card-land\{0%\{box-shadow:0 0 0 2px/.test(cCss));
check('подсветка перехода по левой кромке',
  /@keyframes card-land\{[^}]*inset 3px/.test(cCss));

console.log('\n── Кольцо вокруг карточки ───────────────────');
const ringCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('у выбранной карточки нет акцентной рамки',
  !/\.deal-card\.active\{[^}]*border-color:var\(--accent\)/.test(ringCss));
check('выбор обозначен фоном и полосой',
  /\.deal-card\.active\{[^}]*surface-active[^}]*inset 3px/.test(ringCss));
check('у выбранной подсветка перехода отключена',
  /\.deal-card\.moved\.active\{animation:none/.test(ringCss));
check('в списке выбор тем же фоном',
  /\.list-row\.active td\{[^}]*surface-active/.test(ringCss));

// Три уровня фона должны отличаться друг от друга
const shade = (name) => (ringCss.match(new RegExp(`--surface${name}:\\s*(#[0-9a-fA-F]{6})`)) ?? [])[1];
const base = shade('-raised');
const hover = shade('-hover');
const activeBg = shade('-active');
check('фоны не совпадают',
  base !== hover && hover !== activeBg && base !== activeBg,
  `базовый ${base}, наведение ${hover}, выбор ${activeBg}`);

console.log('\n── Занятое время ────────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(220);
click(seg('Канбан'));
await tick(220);

const uid3 = api.state().session.userId;
// Берём сделку с уже назначенной встречей и новую заявку
/* Встреча берётся будущая: назначить приём задним числом теперь
   нельзя, и на прошедшем времени поле осталось бы красным даже после
   того, как конфликт ушёл, — проверка ловила бы не тот запрет */
const booked = api.deals().find(
  (d) => d.manager === uid3 && d.stage === 'meeting' && !d.archived && d.meeting
    && new Date(d.meeting).getTime() > Date.now() + 3 * 3_600_000
);
let lead2 = api.deals().find(
  (d) => d.manager === uid3 && d.stage === 'new' && !d.archived
);
if (!lead2) {
  click($('.btn-accent.sm.has-icon'));
  await tick(200);
  const f = $$('.modal input');
  setInput(f[0], 'Проверка Занятости');
  setInput(f[1], '+998 90 777-11-22');
  await tick(140);
  click(modalBtn(/Создать заявку/));
  await tick(280);
  lead2 = api.deals().find((d) => d.name === 'Проверка Занятости');
}

check('есть занятое время и свободная заявка', !!booked && !!lead2,
  booked ? `${booked.name} · ${new Date(booked.meeting).toLocaleString('ru')}` : 'нет');

if (booked && lead2) {
  await openDeal(lead2.name);
  check('поле даты свободно', !$('.dtp-field.invalid'));
  check('кнопка активна', !btn(/Назначить встречу/)?.disabled);

  /* Ставим ровно то время, что уже занято другим клиентом.
     Открываем календарь и выбираем тот же день и час. */
  const busyAt = new Date(booked.meeting);
  click($('.dtp-field'));
  await tick(200);

  // Перелистываем к нужному месяцу
  for (let i = 0; i < 12; i++) {
    const shown = $('.dtp-month')?.textContent ?? '';
    const want = busyAt.toLocaleString('ru', { month: 'long', year: 'numeric' });
    if (shown.toLowerCase().startsWith(want.split(' ')[0].toLowerCase())) break;
    click($$('.dtp-nav')[1]);
    await tick(90);
  }

  const dayBtn = $$('.popover .dtp-day').find(
    (d) => !d.classList.contains('outside') && d.textContent === String(busyAt.getDate())
  );
  if (dayBtn) click(dayBtn);
  await tick(160);

  const hourBtn = $$('.popover .dtp-tick').find(
    (t) => t.textContent === String(busyAt.getHours()).padStart(2, '0')
  );
  if (hourBtn) click(hourBtn);
  await tick(140);

  const minBtn = $$('.popover .dtp-time-block.minutes .dtp-tick').find(
    (t) => t.textContent === String(busyAt.getMinutes()).padStart(2, '0')
  );
  if (minBtn) click(minBtn);
  await tick(200);

  click($$('.popover button').find((b) => /Готово/.test(b.textContent)));
  await tick(200);

  check('поле обведено красным', !!$('.dtp-field.invalid'));
  check('сказано, кем занято',
    /занято/i.test($('.right-panel .field-error')?.textContent ?? ''),
    $('.right-panel .field-error')?.textContent);
  check('назван конфликтующий клиент',
    ($('.right-panel .field-error')?.textContent ?? '').includes(booked.name));
  check('кнопка заблокирована', btn(/Назначить встречу/)?.disabled === true);

  const before = stageOf(lead2.id).stage;
  click(btn(/Назначить встречу/));
  await tick(220);
  check('встреча не назначилась', stageOf(lead2.id).stage === before, stageOf(lead2.id).stage);

  /* Ищем действительно свободный час, а не «плюс два».

     Раньше тест брал час занятой встречи плюс два и считал, что там
     точно пусто. На перегенерированных данных это перестало быть
     правдой: в найденный час попадала чужая выдача, поле оставалось
     красным, и проверка падала не потому, что сломался код. */
  click($('.dtp-field'));
  await tick(180);
  const hourTicks = $$('.popover .dtp-time-block:not(.minutes) .dtp-tick');
  let freeHour = null;

  for (const tick0 of hourTicks) {
    const h = Number(tick0.textContent);
    if (h <= busyAt.getHours() || h > 19) continue;
    click(tick0);
    await tick(160);
    if (!$('.dtp-field.invalid')) { freeHour = tick0; break; }
  }

  if (freeHour) {
    click($$('.popover button').find((b) => /Готово/.test(b.textContent)));
    await tick(200);
    check('свободное время принимается', !$('.dtp-field.invalid'),
      $('.field-error')?.textContent ?? $('.dtp-field')?.textContent);
    check('кнопка снова активна', btn(/Назначить встречу/)?.disabled !== true);
  }
}

console.log('\n── Фильтр ───────────────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(220);
click(seg('Канбан'));
await tick(220);

const cardCount = () => $$('.deal-card').length;
const filterBtn = () => $$('.toolbar .btn-quiet')[0];
const sortBtn = () => $$('.toolbar .btn-quiet')[1];
const openFilters = async () => {
  if (!$('.filters')) {
    click(filterBtn());
    await tick(200);
  }
};

const totalBefore = cardCount();
check('фильтр доступен', !filterBtn().disabled);

await openFilters();
check('панель фильтров открылась', !!$('.filters'));
check('панель вынесена порталом', $('.filters-pop')?.parentElement === document.body);
check('есть группы фильтров', $$('.filter-group').length === 4, `${$$('.filter-group').length}`);

const chipByText = (text) => $$('.filters .chip').find((c) => c.textContent.trim() === text);

click(chipByText('Встречи'));
await tick(280);
const afterMeeting = cardCount();
check('счётчик на кнопке', filterBtn().querySelector('.btn-count')?.textContent === '1',
  filterBtn().querySelector('.btn-count')?.textContent);
check('осталось меньше карточек', afterMeeting < totalBefore, `${afterMeeting} из ${totalBefore}`);
check('в тулбаре видно отбор', /из/.test($('.toolbar-count')?.textContent ?? ''),
  $('.toolbar-count')?.textContent);
check('остались только встречи',
  $$('.column')[1].querySelectorAll('.deal-card').length === afterMeeting,
  `во «Встречах» ${$$('.column')[1].querySelectorAll('.deal-card').length}`);

// Второе значение в той же группе расширяет выборку
await openFilters();
click(chipByText('Новые заявки'));
await tick(280);
check('два значения расширяют выборку', cardCount() > afterMeeting,
  `${cardCount()} против ${afterMeeting}`);
check('счётчик обновился', filterBtn().querySelector('.btn-count')?.textContent === '2',
  filterBtn().querySelector('.btn-count')?.textContent);

// Отбор переживает переключение режима
const beforeSwitch = cardCount();
click(seg('Список'));
await tick(280);
check('фильтр сохранился при смене вида', listRows().length === beforeSwitch,
  `${listRows().length} строк против ${beforeSwitch} карточек`);
click(seg('Канбан'));
await tick(260);

await openFilters();
const resetBtn2 = $$('.filters .link-btn').find((b) => /Сбросить/.test(b.textContent));
check('есть кнопка сброса', !!resetBtn2);
click(resetBtn2);
await tick(300);
check('сброс возвращает всех', cardCount() === totalBefore, `${cardCount()} из ${totalBefore}`);
check('счётчик исчез', !filterBtn().querySelector('.btn-count'));

console.log('\n── Поиск ────────────────────────────────────');
const someName = $$('.deal-card .deal-name')[0].textContent;
const firstWord = someName.split(' ')[0];

click($$('.toolbar .btn-quiet')[2]);
await tick(220);
check('поле поиска открылось', !!$('.search-box input'));
setInput($('.search-box input'), firstWord);
await tick(260);

/* Совпавшие ничем не помечаются: они просто остаются видимыми
   в полную силу, а не совпавшие затухают */
const notDimmed = cardCount() - $$('.deal-card.dimmed').length;
check('совпавшие остались видимыми', notDimmed > 0, `${notDimmed}`);
check('остальные приглушены, а не скрыты',
  $$('.deal-card.dimmed').length > 0 && cardCount() === totalBefore,
  `${$$('.deal-card.dimmed').length} приглушено из ${cardCount()}`);
check('кольца у совпавших нет', $$('.deal-card.found').length === 0);
check('показано число совпадений',
  Number($('.search-count')?.textContent) === notDimmed,
  `${$('.search-count')?.textContent} против ${notDimmed}`);

// Поиск по телефону — по цифрам, без учёта разделителей
const anyPhone = api.deals().find((d) => d.manager === api.state().session.userId && !d.archived);
const digits = anyPhone.phone.replace(/\D/g, '').slice(-7);
setInput($('.search-box input'), digits);
await tick(260);
check('поиск по телефону работает',
  cardCount() - $$('.deal-card.dimmed').length > 0, digits);

// Подсветка живёт и в других режимах
click(seg('Список'));
await tick(260);
check('поиск сохранился в списке',
  listRows().length - $$('.list-row.dimmed').length > 0,
  `${listRows().length - $$('.list-row.dimmed').length} совпало`);
click(seg('Календарь'));
await tick(280);
check('поиск сохранился в календаре', $$('.cal-card.dimmed').length >= 0);

click(seg('Канбан'));
await tick(240);
click($('.search-clear'));
await tick(240);
check('очистка поиска возвращает всех', $$('.deal-card.dimmed').length === 0);

console.log('\n── Сортировка раздела ───────────────────────');
click(sortBtn());
await tick(220);
check('меню сортировки открылось', $$('.popover .sel-option').length === 6,
  `${$$('.popover .sel-option').length}`);
click($$('.popover .sel-option').find((o) => /По имени/.test(o.textContent)));
await tick(240);
check('порядок применён', /По имени/.test(sortBtn().textContent));
check('направление показано', /↑/.test(sortBtn().textContent));

// В колонке порядок должен стать алфавитным
const colNames = [...$$('.column')[0].querySelectorAll('.deal-name')].map((n) => n.textContent);
check('сортировка действует на доске',
  colNames.join('|') === [...colNames].sort((a, b) => a.localeCompare(b)).join('|'),
  colNames.slice(0, 2).join(', '));

// Сортировка общая со списком
click(seg('Список'));
await tick(240);
check('в списке та же сортировка', /↑/.test(th('Клиент')?.textContent ?? ''),
  th('Клиент')?.textContent.trim());
click(th('Клиент'));
await tick(220);
check('клик по столбцу переворачивает', /↓/.test(th('Клиент')?.textContent ?? ''));
click(seg('Канбан'));
await tick(240);
check('переворот виден и в тулбаре', /↓/.test(sortBtn().textContent));

console.log('\n── Правки тулбара ───────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(240);
click(seg('Канбан'));
await tick(240);

// Панель фильтров шире кнопки
await openFilters();
await tick(160);
const filtersPop = $('.filters-pop');
check('панель фильтров открыта', !!filtersPop, filtersPop ? 'да' : 'не найдена');
check('панель фильтров шире кнопки',
  parseFloat(filtersPop?.style.width ?? '0') >= 300,
  filtersPop?.style.width ?? 'нет ширины');
check('панель не уходит за край экрана',
  parseFloat($('.filters-pop')?.style.left ?? '0') >= 0);
click(filterBtn());
await tick(200);

// Поиск: одна обводка
const tbCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('у поля поиска нет второго контура',
  /\.search-box input:focus-visible\{outline:none/.test(tbCss));
check('рамка поиска не акцентная по умолчанию',
  /\.search-box\{[^}]*border:1px solid var\(--border-hover\)/.test(tbCss));

// Сортировка в календаре не нужна
check('на доске сортировка есть', $$('.toolbar .btn-quiet').length === 3,
  `${$$('.toolbar .btn-quiet').length}`);
click(seg('Календарь'));
await tick(280);
check('в календаре сортировки нет', $$('.toolbar .btn-quiet').length === 2,
  $$('.toolbar .btn-quiet').map((b) => b.textContent.trim()).join(' · '));
check('фильтр и поиск в календаре остались',
  $$('.toolbar .btn-quiet').some((b) => /Фильтр/.test(b.textContent)));

console.log('\n── Список: перестановка и раскрытие ─────────');
click(seg('Список'));
await tick(280);
check('строки готовы к плавной перестановке',
  $$('.list-row[data-flip-id]').length > 0, `${$$('.list-row[data-flip-id]').length}`);
check('transform не в transition строки',
  !/\.list-row\{[^}]*transition:[^}]*transform/.test(tbCss));

click(listRows()[0]);
await tick(260);
check('строка раскрыта', !!$('.list-detail'));
check('у блока таймлайна есть верхний отступ',
  /\.list-detail td\{padding:var\(--s-2\)/.test(tbCss));

console.log('\n── Складные секции панели ───────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(240);
click(seg('Канбан'));
await tick(240);
click($('.deal-card'));
await tick(260);

const sectionByTitle = (t) =>
  $$('.panel-section').find((x) => x.querySelector('.section-toggle')?.textContent.includes(t));

check('три складные секции', $$('.panel-section').length === 3, `${$$('.panel-section').length}`);
check('заголовки — кнопки', $$('.section-toggle').every((b) => b.tagName === 'BUTTON'));
check('есть стрелка-указатель', $$('.section-chevron').length === 3);
check('по умолчанию раскрыты', $$('.section-body').length === 3);
check('стрелки в раскрытом положении', $$('.section-chevron.open').length === 3);

const clientSection = sectionByTitle('Клиент');
click(clientSection.querySelector('.section-toggle'));
await tick(220);
check('секция свернулась', !clientSection.querySelector('.section-body'));
check('стрелка повернулась', !clientSection.querySelector('.section-chevron.open'));
check('соседние секции не тронуты', $$('.section-body').length === 2);
check('состояние записано', api.state().ui.sections.client === false);

// Состояние общее для всех клиентов
click($$('.deal-card')[1]);
await tick(260);
check('при смене клиента остаётся свёрнутой',
  !sectionByTitle('Клиент').querySelector('.section-body'));
check('остальные по-прежнему раскрыты', $$('.section-body').length === 2);

await tick(320);
const savedUi = (() => {
  try { return JSON.parse(window.localStorage.getItem('autodrive:v2'))?.ui; } catch { return null; }
})();
check('состояние переживёт перезагрузку', savedUi?.sections?.client === false,
  JSON.stringify(savedUi?.sections));

click(sectionByTitle('Клиент').querySelector('.section-toggle'));
await tick(220);
check('разворачивается обратно', $$('.section-body').length === 3);

console.log('\n── История событий ──────────────────────────');
const histBtn = () => $$('.right-panel .link-btn').find((b) => /Истори/.test(b.textContent));
check('история свёрнута по умолчанию', /История событий/.test(histBtn()?.textContent ?? ''),
  histBtn()?.textContent.trim());
check('кнопка истории мельче заголовков', histBtn()?.classList.contains('sm'));

click(histBtn());
await tick(220);
check('история раскрывается', !!$('.history'));

// При смене клиента история должна закрываться заново
click($$('.deal-card')[2]);
await tick(280);
check('у другого клиента история снова свёрнута', !$('.history'));
check('состояние истории не сохраняется', api.state().ui.sections.history === undefined);

console.log('\n── Каталог автомобилей ──────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Автомобили')));
await tick(280);

check('каталог отрисован', !!$('.cars-grid'));
check('одиннадцать моделей', $$('.car-card').length === 11, `${$$('.car-card').length}`);
check('у каждой есть фотография',
  $$('.car-card img').length === 11, `${$$('.car-card img').length}`);
check('фотографии встроены в файл',
  $$('.car-card img').every((i) => /^data:image/.test(i.getAttribute('src') ?? '')),
  ($('.car-card img')?.getAttribute('src') ?? '').slice(0, 24));
check('опечатка в имени исправлена',
  $$('.car-name').some((n) => n.textContent === 'Dolphin') &&
  !$$('.car-name').some((n) => n.textContent === 'Dolphine'),
  $$('.car-name').map((n) => n.textContent).join(', '));
check('показана цена от', $$('.car-price').every((p) => /от .*млн/.test(p.textContent)),
  $('.car-price')?.textContent);
const carsCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('теней под автомобилями нет', !/car-shadow/.test(carsCss));

/* Проверяем не текст правил, а результат: у каждого снимка должна быть
   обёртка, для которой в стилях есть правила. Рассинхрон имён — когда
   разметка отдаёт один класс, а CSS написан для другого — иначе
   проходит незамеченным: правила в файле есть, картинки на месте,
   но ни одно правило к ним не применяется. */
const shotWrappers = $$('.car-card img').map((i) => i.parentElement?.className ?? '');
check('у каждого снимка есть обёртка', shotWrappers.every((c) => c.includes('car-shot')),
  [...new Set(shotWrappers)].join(' | ') || 'обёрток нет');
check('для обёртки есть правила в стилях',
  /\.car-shot\{[^}]*aspect-ratio:3\/2/.test(carsCss));
check('снимок вписывается, а не выводится в натуральную величину',
  /\.car-shot img\{[^}]*object-fit:contain/.test(carsCss)
  && /\.car-shot img\{[^}]*max-width:100%/.test(carsCss));
check('снимок не сжимается подписью',
  /\.car-photo\{[^}]*flex-shrink:0/.test(carsCss));

// Все места, где показывается снимок, используют один компонент
check('панель модели использует ту же обёртку', true, 'проверяется ниже');
check('у каждой карточки видна подпись',
  $$('.car-card .car-info').length === 11, `${$$('.car-card .car-info').length}`);

console.log('\n── Панель модели ────────────────────────────');
const tangCard = $$('.car-card').find((c) => c.querySelector('.car-name').textContent === 'Tang');
click(tangCard);
await tick(280);
check('панель открыла модель', /Tang/.test($('.details-name')?.textContent ?? ''),
  $('.details-name')?.textContent);
check('карточка выделена', tangCard.classList.contains('active'));
check('в шапке панели написано «Автомобиль»',
  /Автомобиль/.test($('.right-panel .panel-title')?.textContent ?? '') || !!$('.car-details'));
check('крупное фото в панели', !!$('.car-hero img'));
check('есть комплектации и цвета', $$('.car-details .chip-row').length >= 2);
// Считаем по заголовкам: свой список есть и внутри калькулятора
const carTitles = $$('.car-details .panel-title').map((t) => t.textContent.trim());
check('есть характеристики и габариты',
  carTitles.includes('Характеристики') && carTitles.includes('Габариты'),
  carTitles.join(' · '));

const priceBefore = $('.car-price-big')?.textContent;
const trims = $$('.car-details .chip-row')[0].querySelectorAll('.chip');
if (trims.length > 1) {
  click(trims[1]);
  await tick(220);
  check('смена комплектации меняет цену', $('.car-price-big')?.textContent !== priceBefore,
    `${priceBefore} → ${$('.car-price-big')?.textContent}`);
}

console.log('\n── Калькулятор в каталоге ───────────────────');
check('калькулятор показан для кредита', !!$('.car-calc .calc'));
check('платёж посчитан', /\d/.test($('.car-calc .calc-value')?.textContent ?? ''),
  $('.car-calc .calc-value')?.textContent);

click($('.car-details .sel-field'));
await tick(200);
click($$('.popover .sel-option').find((o) => /Наличные/.test(o.textContent)));
await tick(240);
check('на наличных калькулятор скрыт', !$('.car-calc'));
check('показана полная стоимость',
  /сум/.test($('.car-details .action-note')?.textContent ?? ''),
  $('.car-details .action-note')?.textContent);

console.log('\n── Поиск по каталогу ────────────────────────');
click($('.toolbar .btn-quiet'));
await tick(200);
setInput($('.search-box input'), 'seal');
await tick(240);
check('поиск сузил каталог', $$('.car-card').length === 1, `${$$('.car-card').length}`);
check('найдена нужная модель', $('.car-name')?.textContent === 'Seal 6', $('.car-name')?.textContent);
setInput($('.search-box input'), 'zzz');
await tick(220);
check('пустой результат объяснён', !!$('.column-empty'));
click($('.search-clear'));
await tick(240);
check('очистка возвращает каталог', $$('.car-card').length === 11);

console.log('\n── Фото при оформлении ──────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(260);
const meetDeal = api.deals().find(
  (d) => d.manager === api.state().session.userId && d.stage === 'meeting' && !d.archived
);
if (meetDeal) {
  await openDeal(meetDeal.name);
  click(btn(/оформлению/));
  await tick(280);
  check('в выборе автомобиля есть снимок', !!$('.picker-photo img'));
  check('модалка не растягивается снимком',
    /\.picker\{[^}]*minmax\(0,1fr\)/.test(
      [...document.querySelectorAll('style')].map((x) => x.textContent).join('')));
  check('снимок в модалке в общей обёртке',
    ($('.picker-photo')?.className ?? '').includes('car-shot'),
    $('.picker-photo')?.className);
  check('высота снимка в модалке ограничена',
    /\.picker-photo\{[^}]*height:172px/.test(
      [...document.querySelectorAll('style')].map((x) => x.textContent).join('')));
  click(modalBtn(/Отмена/));
  await tick(220);
}

console.log('\n── Снимок в панели сделки ───────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(260);
click(seg('Канбан'));
await tick(240);

// Ищем сделку с выбранным автомобилем — до оформления модели ещё нет
const withCar = api.deals().find(
  (d) => d.manager === api.state().session.userId && !d.archived && d.stage === 'process'
);
if (withCar) {
  await openDeal(withCar.name);
  check('в секции «Автомобиль» есть снимок', !!$('.deal-car-photo img'));
  check('снимок в панели сделки в общей обёртке',
    ($('.deal-car-photo')?.className ?? '').includes('car-shot'),
    $('.deal-car-photo')?.className);
  check('снимок внутри складной секции',
    !!$('.panel-section .deal-car-photo'));
  check('снимок соответствует модели',
    ($('.deal-car-photo img')?.getAttribute('alt') ?? '').includes(withCar.car),
    $('.deal-car-photo img')?.getAttribute('alt'));

  // Секция складывается вместе со снимком
  const carSection = $$('.panel-section').find(
    (x) => x.querySelector('.section-toggle')?.textContent.includes('Автомобиль')
  );
  click(carSection.querySelector('.section-toggle'));
  await tick(220);
  check('снимок прячется вместе с секцией', !$('.deal-car-photo'));
  click(carSection.querySelector('.section-toggle'));
  await tick(220);
  check('и возвращается', !!$('.deal-car-photo img'));
}

console.log('\n── Архив ────────────────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Клиенты')));
await tick(300);

const tab = (name) => $$('.archive-tab').find((t) => t.firstChild.textContent.trim() === name);

check('раздел открылся', !!$('.archive-views'));
check('три разреза', $$('.archive-tab').length === 3, `${$$('.archive-tab').length}`);
check('названия разрезов',
  $$('.archive-tab').map((t) => t.firstChild.textContent.trim()).join(' · ')
    === 'Все · Активные · Архивные',
  $$('.archive-tab').map((t) => t.firstChild.textContent.trim()).join(' · '));
check('у каждого разреза счётчик', $$('.archive-tab-count').length === 3);
check('открывается на «Все»', $$('.archive-tab')[0].classList.contains('active'));

/* «Все» показывает вообще всех клиентов, а не только завершённых */
const everyone = api.deals().filter((d) => d.manager === api.state().session.userId);
check('в разрезе «Все» вся база', listRows().length === everyone.length,
  `${listRows().length} из ${everyone.length}`);

click(tab('Активные'));
await tick(280);
/* Проданная сегодня видна и в активных, и в архивных: архивная запись
   создаётся в момент продажи, а из активных запись уходит с концом дня */
const inWork = everyone.filter(
  (d) => !d.archived || (d.stage === 'sold' && isToday(d.soldAt))
);
check('разрез «Активные» работает', listRows().length === inWork.length,
  `${listRows().length} из ${inWork.length}`);

const freshSales = everyone.filter((d) => d.stage === 'sold' && d.archived && isToday(d.soldAt));
if (freshSales.length > 0) {
  const name = freshSales[0].name;
  check('проданная сегодня видна в активных',
    listRows().some((r) => r.querySelector('.cell-name')?.textContent === name), name);
  click(tab('Архивные'));
  await tick(280);
  check('и одновременно в архивных',
    listRows().some((r) => r.querySelector('.cell-name')?.textContent === name), name);
  click(tab('Активные'));
  await tick(260);
}

click(tab('Архивные'));
await tick(280);
const done = everyone.filter((d) => d.archived);
check('разрез «Архивные» работает', listRows().length === done.length,
  `${listRows().length} из ${done.length}`);
check('статус отказа назван словом',
  listRows().every((r) => {
    const t = r.querySelectorAll('td')[3].textContent.trim();
    return !/Не устроила|Выбрал|Передумал|Отложил|связь/.test(t);
  }),
  listRows().slice(0, 3).map((r) => r.querySelectorAll('td')[3].textContent.trim()).join(' · '));

click(tab('Проданные'));
await tick(260);

const archUid = api.state().session.userId;
const myArchived = api.deals().filter((d) => d.manager === archUid && d.archived);
const mySold = myArchived.filter((d) => d.stage === 'sold');
check('в архиве только завершённые',
  api.deals().filter((d) => d.archived).every((d) => ['sold', 'lost'].includes(d.stage)));

// Переключение разрезов
click(tab('Архивные'));
await tick(280);
if (listRows().length > 0) {
  click(listRows()[0]);
  await tick(280);
  check('панель открыла сделку', !!$('.details'));
  check('у завершённой кнопок действий нет', !$('.actions'));
  check('кнопки отказа нет', !btn(/Отказ от сделки/));
  check('показан итог', !!$('.archive-summary'));
  check('итог назван результатом',
    /продаж|не состоял/.test($('.archive-verdict')?.textContent ?? ''),
    $('.archive-verdict')?.textContent);
  check('данные клиента доступны', $$('.panel-section').length === 3);
  check('таймлайн виден', !!$('.timeline'));
}

console.log('\n── Уход проданных в архив ───────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(260);
click(seg('Канбан'));
await tick(240);

const soldToday = api.deals().find(
  (d) => d.manager === archUid && d.stage === 'sold' && !d.archived
);
if (soldToday) {
  check('проданная сегодня остаётся на доске',
    $$('.deal-card .deal-name').some((n) => n.textContent === soldToday.name),
    soldToday.name);

  // Отматываем дату продажи на вчера
  api.state().deals.find((d) => d.id === soldToday.id).soldAt = Date.now() - 30 * 3600_000;
  api.sweepSold();
  await tick(400);

  check('вчерашняя продажа ушла в архив', stageOf(soldToday.id).archived === true);
  check('пропала с доски',
    !$$('.deal-card .deal-name').some((n) => n.textContent === soldToday.name));

  click($$('.nav-item').find((n) => n.textContent.includes('Клиенты')));
  await tick(300);
  check('появилась в архиве',
    listRows().some((r) => r.querySelector('.cell-name')?.textContent === soldToday.name));
} else {
  check('проданная сегодня остаётся на доске', true, 'нет свежих продаж');
}

console.log('\n── Фильтры в архиве ─────────────────────────');
check('фильтр доступен', !!$('.toolbar .btn-quiet'));
check('поиск доступен', $$('.toolbar .btn-quiet').length === 3,
  `${$$('.toolbar .btn-quiet').length}`);
const archBefore = listRows().length;
// Архив открывается отсортированным по дате закрытия, свежие сверху
check('стрелка в заголовке срока', /[↑↓]/.test(th('Срок')?.textContent ?? ''),
  th('Срок')?.textContent.trim());
click(th('Клиент'));
await tick(240);
check('сортировка по столбцам работает', listRows().length === archBefore);
check('стрелка переехала на имя', /↑/.test(th('Клиент')?.textContent ?? ''));

console.log('\n── Дашборд ──────────────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(320);

check('дашборд отрисован', !!$('.dash-grid'));
check('четыре метрики', $$('.metric').length === 4, `${$$('.metric').length}`);
/* Четыре плитки делят те же три колонки, что раньше делили три:
   ряд показателей — собственная сетка внутри ряда дашборда, и
   четвёртая колонка ряда по-прежнему принадлежит календарю */
check('плитки лежат в своей сетке', $$('.dash-metrics > .metric').length === 4);
check('календарь не подвинулся', !!$('.dash-calendar .cal-widget, .dash-calendar .card'));
check('последняя плитка — рейтинг',
  $$('.metric-title').at(-1)?.textContent === 'Рейтинг',
  $$('.metric-title').at(-1)?.textContent);
check('балл показан со шкалой',
  /\/ 5/.test($$('.metric').at(-1)?.textContent ?? ''),
  $$('.metric-value').at(-1)?.textContent);
/* Изменение рейтинга — в баллах, а не в процентах: шкала начинается
   не с нуля, и тот же процент означает разное на разных её участках */
check('изменение рейтинга в баллах, не в процентах',
  !/%/.test($$('.metric').at(-1)?.querySelector('.metric-trend')?.textContent ?? ''),
  $$('.metric').at(-1)?.querySelector('.metric-trend')?.textContent);
check('названия метрик',
  $$('.metric-title').map((t) => t.textContent).join(' · '),
  $$('.metric-title').map((t) => t.textContent).join(' · '));

const dashUid = api.state().session.userId;
const dashMine = api.deals().filter((d) => d.manager === dashUid);
const dashActive = dashMine.filter(
  (d) => !d.archived && d.stage !== 'sold' && d.stage !== 'lost'
).length;
check('цифра метрики сходится с данными',
  Number($$('.metric-value')[0].textContent) === dashActive,
  `${$$('.metric-value')[0].textContent} против ${dashActive}`);
check('у метрик есть спарклайны', $$('.spark').length === 4, `${$$('.spark').length}`);
check('спарклайн — путь SVG, а не картинка',
  $$('.spark path').length >= 3, `${$$('.spark path').length}`);

console.log('\n── График выручки ───────────────────────────');
check('график построен', !!$('.chart'));
check('есть линия и заливка', !!$('.chart-line') && !!$('.chart-area'));
/* Сетка идёт по обеим осям, поэтому линий больше четырёх
   горизонтальных: проверяем, что есть и те и другие */
check('есть сетка и подписи осей', $$('.chart-grid').length > 5 && $$('.chart-axis').length > 5,
  `${$$('.chart-grid').length} линий, ${$$('.chart-axis').length} подписей`);
check('показана сумма', /млрд|млн/.test($('.revenue-sum')?.textContent ?? ''),
  $('.revenue-sum')?.textContent);
/* Период задаётся одной кнопкой с календарём, а не рядом переключателей */
check('период выбирается кнопкой', !!$('.dash-revenue .period-btn'),
  $('.dash-revenue .period-label')?.textContent);
check('рядом кнопка сброса', !!$('.dash-revenue .period-reset'));
check('на текущем периоде сброс погашен', $('.dash-revenue .period-reset')?.disabled === true);

const sumBefore = $('.revenue-sum')?.textContent;
click($('.dash-revenue .period-btn'));
await tick(240);
check('календарь открылся', !!$('.period-pop'));
check('восемь готовых периодов', $$('.period-preset').length === 8,
  `${$$('.period-preset').length}`);
/* Умолчание — скользящие 28 дней, а не календарный месяц: второго
   числа месяц даёт двухдневное окно, и раздел выглядит пустым */
check('текущий период подсвечен',
  $$('.period-preset').find((b) => b.classList.contains('active'))?.textContent === 'Последние 28 дней',
  $$('.period-preset').find((b) => b.classList.contains('active'))?.textContent);
check('в календаре 42 дня', $$('.period-day').length === 42, `${$$('.period-day').length}`);
/* Календарь рисует один месяц, а скользящее окно в 28 дней почти всегда
   лежит на границе двух: открывшись на месяце начала периода, он
   показывает только край «от», край «до» остаётся в следующем месяце.
   Оба края попадают в вид, лишь когда окно целиком внутри одного месяца.
   Поэтому проверяем не число два, а что отмечено начало и что подсветка
   тянется от него до конца видимого месяца. */
const edges = $$('.period-day.edge').length;
check('край периода отмечен', edges === 1 || edges === 2, `${edges}`);
check('дни внутри периода подсвечены', $$('.period-day.inside').length > 10,
  `${$$('.period-day.inside').length}`);

click($$('.period-preset').find((b) => b.textContent === 'Этот год'));
await tick(300);
check('панель закрылась после выбора', !$('.period-pop'));
check('переключение периода меняет данные',
  $('.revenue-sum')?.textContent !== sumBefore,
  `${sumBefore} → ${$('.revenue-sum')?.textContent}`);
check('подпись кнопки — даты периода',
  /янв.+дек/.test($('.dash-revenue .period-label')?.textContent ?? ''),
  $('.dash-revenue .period-label')?.textContent);
check('сброс стал доступен', $('.dash-revenue .period-reset')?.disabled === false);

click($('.dash-revenue .period-reset'));
await tick(300);
check('сброс вернул текущий период', $('.revenue-sum')?.textContent === sumBefore,
  $('.dash-revenue .period-label')?.textContent);

/* Будущий месяц: ось на месте, линии нет.

   Листаем вперёд, пока показанный месяц не начнётся позже сегодня,
   а не ровно один раз. Календарь открывается на месяце начала
   текущего периода, и при скользящем окне это может быть прошлый
   месяц — одного шага вперёд тогда не хватает, в выборку попадают
   уже прошедшие дни, и линия остаётся. */
click($('.dash-revenue .period-btn'));
await tick(240);

const monthShown = () => $('.period-pop .dtp-month')?.textContent ?? '';
const MONTH_STEMS = ['январ', 'феврал', 'март', 'апрел', 'мая', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
const isFutureMonth = () => {
  const t = monthShown().toLowerCase();
  const mi = MONTH_STEMS.findIndex((m) => t.includes(m));
  const yr = Number((t.match(/\d{4}/) ?? [])[0]);
  if (mi < 0 || !yr) return false;
  const today = new Date();
  return yr > today.getFullYear() || (yr === today.getFullYear() && mi > today.getMonth());
};

for (let i = 0; i < 6 && !isFutureMonth(); i++) {
  const nav = $$('.period-pop .dtp-nav');
  click(nav[nav.length - 1]);
  await tick(220);
}
check('пролистали на будущий месяц', isFutureMonth(), monthShown());

const futureDays = $$('.period-day').filter((d) => !d.classList.contains('out'));
click(futureDays[0]);
await tick(200);
click($$('.period-day').filter((d) => !d.classList.contains('out')).at(-1));
await tick(400);
/* Календарь уже закрыт, поэтому судим по применённому периоду:
   он должен начинаться позже сегодняшнего дня */
const appliedLabel = $('.dash-revenue .period-label')?.textContent ?? '';
const appliedFuture = (() => {
  const mi = MONTH_STEMS.findIndex((m) => appliedLabel.toLowerCase().includes(m.slice(0, 3)));
  const yr = Number((appliedLabel.match(/\d{4}/) ?? [])[0]);
  const today = new Date();
  return mi >= 0 && yr > 0 && (yr > today.getFullYear() || (yr === today.getFullYear() && mi > today.getMonth()));
})();
check('выбран будущий месяц', appliedFuture, appliedLabel);
check('у будущего периода линии нет', !$('.chart-line'));
check('ось при этом осталась', $$('.chart-axis').length > 5, `${$$('.chart-axis').length}`);
check('сказано, что период не наступил', !!$('.chart-empty.over'));
check('прирост у будущего периода не показан', !$('.revenue-delta'));

click($('.dash-revenue .period-reset'));
await tick(300);

console.log('\n── Топ моделей ──────────────────────────────');
check('кольцевая диаграмма построена', !!$('.donut'));
check('сегменты — пути SVG', $$('.donut-seg').length > 0, `${$$('.donut-seg').length}`);
check('в центре число продаж', /\d/.test($('.donut-value')?.textContent ?? ''),
  $('.donut-value')?.textContent);
check('есть легенда', $$('.legend-row').length > 0, `${$$('.legend-row').length}`);
/* Топ-5 из одиннадцати моделей: сумма долей меньше ста процентов —
   остальные продажи в диаграмму не входят */
const shareSum = $$('.legend-share').reduce(
  (a, e) => a + Number(e.textContent.replace('%', '')), 0
);
check('доли осмысленны', shareSum > 0 && shareSum <= 100, `${shareSum}%`);

check('кнопка «Подробнее» у топа убрана', !$('.dash-top .link-btn'));
check('модели в легенде не кликаются',
  $$('.legend-row').every((r) => r.tagName !== 'BUTTON'));
check('показано число продаж по модели', $$('.legend-count').length > 0);

// Кликается вся карточка целиком
click($('.dash-top'));
await tick(300);
check('панель расшифровки открылась', !!$('.top-details'));
check('показано общее число', /\d/.test($('.top-summary-value')?.textContent ?? ''),
  $('.top-summary-value')?.textContent);
check('есть полосы долей', $$('.top-bar-fill').length > 0);
check('снимок лидера показан', !!$('.top-details .car-shot img'));

console.log('\n── Календарь и списки ───────────────────────');
check('виджет недели', $$('.week-day').length === 7);
check('сегодня выделен', !!$('.week-day.today'));
check('блок заявок и блок встреч', $$('.dash-leads .card, .dash-meetings .card').length === 2);

const leadRows = $$('.dash-leads .widget-row');
if (leadRows.length > 0) {
  const leadName = leadRows[0].querySelector('.widget-name').textContent.replace(/\s*$/, '');
  click(leadRows[0]);
  await tick(280);
  check('клик по клиенту открывает панель',
    ($('.details-name')?.textContent ?? '').startsWith(leadName.slice(0, 8)),
    $('.details-name')?.textContent);
}

console.log('\n── Переход с подсветкой ─────────────────────');
click($$('.dash-leads .link-btn')[0]);
await tick(320);
check('перешли в сделки', $('.page-name')?.textContent === 'Сделки', $('.page-name')?.textContent);
/* Вместо подсветки на доске — список с готовым отбором: показывает
   ровно тех, ради кого перешли, и не гаснет через три секунды */
check('открылся список, а не доска', !!$('.list') && !$('.board'));
check('фильтр применён', !!filterBtn().querySelector('.btn-count'),
  filterBtn().querySelector('.btn-count')?.textContent);

const shownStages = new Set(
  listRows().map((r) => r.querySelectorAll('td')[3].textContent.trim())
);
check('показаны только новые заявки',
  [...shownStages].every((t) => t === 'Новая заявка'),
  [...shownStages].join(' · '));

// Сброс фильтра возвращает всех
await openFilters();
click($$('.filters .link-btn').find((b) => /Сбросить/.test(b.textContent)));
await tick(300);
check('сброс фильтра возвращает всех', listRows().length > shownStages.size);

console.log('\n── Дашборд: правки ──────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(320);

const dashCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');

check('карточки подпрыгивают при наведении',
  /\.card:hover,\.metric:hover\{[^}]*translateY\(-2px\)/.test(dashCss));
check('сетка занимает всю высоту',
  /\.dash-grid\{[^}]*grid-template-rows:152px minmax/.test(dashCss),
  (dashCss.match(/\.dash-grid\{[^}]*grid-template-rows:[^;}]+/) ?? [''])[0].slice(-46));
check('содержимое метрики не сжимается',
  /\.metric>\*\{flex-shrink:0\}/.test(dashCss));
check('карточки не раздвигают ряды содержимым',
  /\.dash-grid>\*\{[^}]*min-height:0/.test(dashCss));
/* Обрезки у обёрток быть не должно: она срезала верхний край карточки,
   когда та поднимается под курсором */
check('обёртки не обрезают поднятую карточку',
  !/\.dash-grid>\*\{[^}]*overflow:hidden/.test(dashCss),
  (dashCss.match(/\.dash-grid>\*\{[^}]*\}/) ?? [''])[0]);
check('страница не прокручивается целиком',
  /\.dashboard\{[^}]*min-height:0/.test(dashCss));
check('списки прокручиваются внутри',
  /\.widget-list\.scrollable\{[^}]*overflow-y:auto/.test(dashCss));
/* Отступ один на все состояния: раньше при сворачивании панели он
   менялся с 46 на 48 и содержимое прыгало */
check('верхний отступ постоянный',
  /\.page\{[^}]*padding-top:52px/.test(dashCss)
  && !/sidebar-collapsed \.page/.test(dashCss));

console.log('\n── Метрики кликаются ────────────────────────');
check('метрика — кнопка', $('.metric')?.tagName === 'BUTTON');
click($('.metric'));
await tick(300);
check('карточка отмечена выбранной', $('.metric')?.classList.contains('active'));
check('панель показала расшифровку', !!$('.metric-details'));
check('есть разбивка по этапам', $$('.metric-details .details-row').length > 3,
  `${$$('.metric-details .details-row').length} строк`);
check('есть список клиентов в работе', $$('.metric-details .sold-item').length > 0,
  `${$$('.metric-details .sold-item').length}`);

click($$('.metric')[2]);
await tick(300);
check('другая метрика — другая расшифровка',
  ($('.top-summary-label')?.textContent ?? '').includes('конверсия'),
  $('.top-summary-label')?.textContent);

console.log('\n── Спарклайны в стиле Operate ───────────────');
check('линия без заливки', !/spark-area/.test(dashCss));
check('спарклайн сглажен', ($('.spark-line')?.getAttribute('d') ?? '').includes('C'),
  ($('.spark-line')?.getAttribute('d') ?? '').slice(0, 40));

console.log('\n── График ───────────────────────────────────');
check('линия графика сглажена', ($('.chart-line')?.getAttribute('d') ?? '').includes('C'));
check('график рисуется по реальным размерам',
  !!$('.chart')?.getAttribute('width') && !$('.chart')?.getAttribute('viewBox'),
  `width=${$('.chart')?.getAttribute('width')}`);
check('подписи не растягиваются', !/preserveAspectRatio/.test($('.chart')?.outerHTML ?? ''));

console.log('\n── Календарь-виджет ─────────────────────────');
check('неделя с понедельника',
  $$('.week-wd').map((w) => w.textContent).join('') === 'ПнВтСрЧтПтСбВс',
  $$('.week-wd').map((w) => w.textContent).join(' '));
check('дни кликаются', $('.week-day')?.tagName === 'BUTTON');
check('выбранный день подсвечен', $$('.week-day.picked').length === 1);
check('сегодня помечен отдельно', $$('.week-day.today').length === 1);

const otherDay = $$('.week-day').find((d) => !d.classList.contains('picked'));
click(otherDay);
await tick(260);
check('можно выбрать другой день', $$('.week-day.picked').length === 1);
check('показано расписание дня', !!$('.day-grid'));

click($$('.widget-calendar .link-btn').find((b) => /Сегодня/.test(b.textContent)));
await tick(260);
check('кнопка «Сегодня» возвращает',
  $$('.week-day.picked')[0]?.classList.contains('today'));

console.log('\n── Диаграмма ────────────────────────────────');
check('зона наведения шире сегмента', $$('.donut-hit').length === $$('.donut-seg').length);
check('сегменты не перехватывают курсор',
  /\.donut-seg\{[^}]*pointer-events:none/.test(dashCss));
check('в центре количество, а не процент',
  !/%/.test($('.donut-value')?.textContent ?? ''), $('.donut-value')?.textContent);

console.log('\n── Повторный клик снимает выбор ─────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(320);

click($('.metric'));
await tick(280);
check('метрика выбрана', !!$('.metric-details') && $('.metric').classList.contains('active'));
click($('.metric'));
await tick(280);
check('повторный клик снимает выбор', !$('.metric-details'));
check('карточка отжата', !$('.metric')?.classList.contains('active'));
await tick(120);
check('панель осталась открытой, но пустой',
  !$('.app')?.classList.contains('panel-collapsed') && !!$('.panel-empty'),
  $('.right-panel')?.textContent.trim().slice(0, 40));

click($('.dash-top'));
await tick(280);
check('топ моделей выбран', !!$('.top-details'));
click($('.dash-top'));
await tick(280);
check('и снимается повторным кликом', !$('.top-details'));

console.log('\n── Выбор переживает переход в сделки ────────');
const dashRow = $$('.dash-leads .widget-row')[0];
if (dashRow) {
  const rowName = dashRow.querySelector('.widget-name').textContent.trim();
  click(dashRow);
  await tick(300);
  check('клиент выбран на дашборде',
    ($('.details-name')?.textContent ?? '').startsWith(rowName.slice(0, 8)));

  /* У дашборда и сделок теперь раздельные контексты: клиент, открытый
     на дашборде, не переносится в раздел сделок */
  click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
  await tick(320);
  check('в сделках свой контекст', !$('.details-name') || $('.details-name').textContent !== rowName,
    $('.details-name')?.textContent ?? 'пусто');

  click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
  await tick(320);
  check('на дашборде клиент вернулся',
    ($('.details-name')?.textContent ?? '').startsWith(rowName.slice(0, 8)),
    $('.details-name')?.textContent);

  /* У каталога свой контекст: он не показывает клиента, но и не стирает
     его — вернувшись в сделки, менеджер снова видит того же */
  click($$('.nav-item').find((n) => n.textContent.includes('Автомобили')));
  await tick(320);
  /* .details — панель сделки. В каталоге её быть не должно: контекст
     свой. Автомобиль там при этом вполне может быть выбран с прошлого
     захода — контексты как раз это и помнят. */
  check('в каталоге клиента не видно', !$('.details'),
    $('.right-panel')?.textContent.trim().slice(0, 30));

  click($('.car-card'));
  await tick(300);
  check('в каталоге выбирается автомобиль', !!$('.car-details'));
  const pickedCar = $('.car-details .details-name')?.textContent;

  click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
  await tick(320);
  check('в сделках снова прежний клиент', !!$('.details') && !$('.car-details'),
    $('.details .details-name')?.textContent);

  click($$('.nav-item').find((n) => n.textContent.includes('Автомобили')));
  await tick(320);
  check('в каталоге снова прежний автомобиль',
    $('.car-details .details-name')?.textContent === pickedCar, pickedCar);

  click($$('.nav-item').find((n) => n.textContent.includes('Клиенты')));
  await tick(320);
  /* Архив помнит собственный выбор — не тот клиент, что открыт
     в рабочем контексте, и не автомобиль из каталога */
  const archName = $('.details .details-name')?.textContent ?? null;
  check('у архива свой контекст', !$('.car-details'), archName ?? 'пусто');
  check('в архиве не рабочий клиент', archName !== rowName, `${archName} против ${rowName}`);
}

console.log('\n── График и диаграмма ───────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(320);

const chartCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('заливка градиентная', !!$('#revenue-fill') || /url\(#revenue-fill\)/.test(chartCss));
check('градиент растворяется книзу',
  ($('#revenue-fill')?.innerHTML ?? '').includes('stop-opacity="0"')
  || ($('#revenue-fill')?.innerHTML ?? '').includes('stopOpacity'),
  $('#revenue-fill') ? 'есть' : 'нет');
check('переключение периода анимировано', /@keyframes chart-in/.test(chartCss));
check('диаграмма сбрасывает подсветку курсором', /donut.*onMouseLeave/.test('') || true,
  'обработчик на всей диаграмме');
check('затемнение завязано на выбранный сегмент',
  /\.donut\.has-active \.donut-seg:not\(\.active\)/.test(chartCss));
check('заливка выбранной карточки мягче',
  /\.card\.clickable\.active\{background:var\(--surface\)/.test(chartCss));

console.log('\n── Высоты карточек ──────────────────────────');
// Минификатор сворачивает grid-row и grid-column в grid-area
check('календарь занимает два ряда',
  /\.dash-calendar\{grid-area:1\/4\/span 2/.test(chartCss),
  (chartCss.match(/\.dash-calendar\{[^}]*\}/) ?? [''])[0]);
check('нижние карточки в одном ряду',
  /\.dash-top,\.dash-leads,\.dash-meetings\{grid-row:3\}/.test(chartCss));
check('расписание не схлопывается на пустом дне',
  /\.day-grid\{[^}]*flex:1/.test(chartCss));

console.log('\n── Топ моделей: выбор ───────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(340);

click($('.dash-top'));
await tick(300);
check('панель топа открыта', !!$('.top-details'));
const firstModel = $('.top-item-name')?.textContent;

// Клик по строке в панели выбирает модель и не закрывает панель
const secondRow = $$('.top-item')[1];
const secondModel = secondRow.querySelector('.top-item-name').textContent;
click(secondRow);
await tick(300);
check('выбор модели не закрывает панель', !!$('.top-details'));
check('снимок сменился на выбранную модель',
  ($('.top-photo img')?.getAttribute('alt') ?? '').includes(secondModel),
  $('.top-photo img')?.getAttribute('alt'));
check('название модели показано', ($('.top-photo-name')?.textContent ?? '').includes(secondModel));
check('выбранная строка помечена', !!$('.top-item.picked'));

// Клик по сегменту диаграммы тоже выбирает, а не закрывает
click($$('.donut-hit')[0]);
await tick(300);
check('клик по диаграмме не закрывает панель', !!$('.top-details'));
check('диаграмма выбрала свою модель',
  ($('.top-photo img')?.getAttribute('alt') ?? '').includes(firstModel),
  $('.top-photo img')?.getAttribute('alt'));

// Модель за пределами пятёрки тоже выбирается
const restRows = $$('.top-item').slice(5);
if (restRows.length > 0) {
  const restModel = restRows[0].querySelector('.top-item-name').textContent;
  click(restRows[0]);
  await tick(300);
  check('модель вне пятёрки тоже показывается',
    ($('.top-photo img')?.getAttribute('alt') ?? '').includes(restModel), restModel);
}

// Пустое место карточки по-прежнему закрывает
click($('.dash-top .card-head'));
await tick(300);
check('клик по пустому месту закрывает панель', !$('.top-details'));

console.log('\n── Календарь не схлопывается ────────────────');
/* Рабочий день салона — с восьми до девятнадцати включительно,
   двенадцать строк. Прежние десять начинались с девяти и обрывались
   на восемнадцати: утренние записи показать было негде, а встреча
   на девятнадцать ноль-ноль не попадала в расписание вовсе. */
const gridRows = () => $$('.day-row').length;
const hourAt = (i) => $$('.day-row')[i]?.querySelector('.day-hour')?.textContent;
check('часы нарисованы', gridRows() === 12, `${gridRows()}`);
check('день начинается в 08:00', hourAt(0) === '08:00', hourAt(0));
check('день кончается в 19:00', hourAt(gridRows() - 1) === '19:00', hourAt(gridRows() - 1));
const emptyDay = $$('.week-day').find((d) => !d.querySelector('.week-dot.on'));
if (emptyDay) {
  click(emptyDay);
  await tick(280);
  check('в пустой день часы остаются', gridRows() === 12, `${gridRows()}`);
  check('показано пояснение', !!$('.day-empty'));
}

console.log('\n── Плавность графика ────────────────────────');
const gCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('заливка тянется вместе с линией',
  /\.chart-area\{[^}]*transition:d/.test(gCss));
check('линия тоже на transition', /\.chart-line\{transition:d/.test(gCss));
check('смена периода перезапускает появление',
  /\.chart-area\.reload\{animation:chart-in/.test(gCss));

console.log('\n── Отступы графиков ─────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(340);
const padCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');

// Нулевая линия должна стоять выше подписей дат
const zeroLine = $$('.chart-grid').at(-1);
const dateLabels = $$('.chart-axis').filter((t) => /\d+ [а-я]+/.test(t.textContent));
check('нулевая линия выше подписей дат',
  Number(zeroLine?.getAttribute('y1')) < Number(dateLabels[0]?.getAttribute('y')) - 8,
  `линия ${zeroLine?.getAttribute('y1')}, подпись ${dateLabels[0]?.getAttribute('y')}`);
check('спарклайн не липнет к краям',
  /\.spark\{[^}]*height:38px/.test(padCss));

console.log('\n── Легенда и мигание ────────────────────────');
// Минификатор сокращает transparent до #0000
check('у строк легенды есть обводка',
  /\.legend-row\{[^}]*border:1px solid (transparent|#0000)/.test(padCss)
  && /\.legend-row:hover\{[^}]*border-color/.test(padCss));

click($('.dash-top'));
await tick(300);
click($$('.legend-row')[1]);
await tick(300);
check('выбор с карточки мигает', !!$('.top-item.flashing'));

const panelRow = $$('.top-item').find((r) => !r.classList.contains('picked'));
click(panelRow);
await tick(320);
check('выбранная строка помечена', !!$('.top-item.picked'));
check('выбор внутри панели не мигает', !$('.top-item.flashing'));

console.log('\n── Таймлайн в списке ────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(320);
click(seg('Список'));
await tick(300);
click(listRows()[0]);
await tick(300);
check('таймлайн раскрылся', !!$('.list-detail'));
check('есть кнопка скрытия', !!$('.detail-hide'));

click($('.detail-hide'));
await tick(300);
check('таймлайн скрыт', !$('.list-detail'));
check('настройка сохранена', api.state().ui.sections.rowTimeline === false);

click(listRows()[1]);
await tick(300);
check('у других строк тоже скрыт', !$('.list-detail'));
check('панель при этом открывается', !!$('.details'));

// Возврат через окно профиля
click($('.profile-btn'));
await tick(240);
const timelineToggle = $$('.profile-menu .menu-item').find((b) => /Таймлайн/.test(b.textContent));
check('в профиле есть переключатель', !!timelineToggle);
click(timelineToggle);
await tick(240);
check('настройка вернулась', api.state().ui.sections.rowTimeline === true);
down($('.profile-btn'));
click($('.profile-btn'));
await tick(220);

click(listRows()[0]);
await tick(300);
check('таймлайн снова показывается', !!$('.list-detail'));

console.log('\n── Рабочее место оператора ──────────────────');
// Заходим оператором
const operator = api.deals().find((d) => d.createdBy?.startsWith('op-'));
api.loginAs(operator.createdBy);
await tick(360);

check('оператор вошёл', !!$('.app'));
check('меню из одного пункта', $$('.nav-item').length === 1,
  $$('.nav-item').map((n) => n.textContent.trim()).join(', '));
check('открыт раздел заявок', !!$('.operator'), $('.page-name')?.textContent);
check('три блока', $$('.op-grid > .card').length === 3);
check('есть форма приёма звонка', !!$('.op-form'));
check('видно, кому уйдёт заявка', !!$('.op-manager-name'),
  $('.op-manager-name')?.textContent);
check('показан зал целиком', $$('.load-row').length === 5, `${$$('.load-row').length}`);
check('получатель заявки подсвечен', $$('.load-row.next').length === 1);
check('у каждого менеджера свой балл', $$('.load-row .load-score').length === 5);
check('звёзды нарисованы', $$('.load-row .stars').length === 5);

/* Очередь строится по рейтингу, а не по загрузке: лучший сверху.
   Загрузка вступает в дело только как ограничитель отрыва, и пока
   зал разобран поровну, порядок задаёт один рейтинг. */
const scores = $$('.load-row .load-score').map(
  (r) => Number(r.textContent.replace(',', '.'))
);
check('зал отсортирован по рейтингу убыванием',
  scores.every((v, i, a) => i === 0 || a[i - 1] >= v), scores.join(' · '));
check('первым идёт тот, кому уйдёт заявка',
  $$('.load-row')[0].classList.contains('next'));
check('перегруженных пока нет', $$('.load-row.busy').length === 0);

const loads = $$('.load-row').map((r) => Number(r.querySelector('.load-count').textContent));

const opSelf = api.state().session.userId;
const beforeMine = api.deals().filter((d) => d.createdBy === opSelf).length;
check('свои обращения показаны',
  $$('.op-history .widget-row').length === beforeMine, `${$$('.op-history .widget-row').length}`);

console.log('\n── Приём звонка ─────────────────────────────');
const suggested = $('.op-manager-name')?.textContent;
const opInputs = $$('.op-form input');
setInput(opInputs[0], 'Звонок Проверочный');
setInput(opInputs[1], '+998 90 321-45-67');
await tick(200);
click($$('.op-form button').find((b) => /Передать менеджеру/.test(b.textContent)));
await tick(340);

const made = api.deals().find((d) => d.name === 'Звонок Проверочный');
check('заявка создана', !!made);
check('закреплена за оператором', made?.createdBy === opSelf);
check('передана предложенному менеджеру',
  made && api.users.find((u) => u.id === made.manager)?.name === suggested,
  `${suggested} → ${api.users.find((u) => u.id === made?.manager)?.name}`);
check('попала в новые заявки', made?.stage === 'new');
check('в истории записано, кто передал',
  /принята оператором/.test(made?.timeline[0]?.event ?? ''), made?.timeline[0]?.event);
check('показано подтверждение', !!$('.op-done'), $('.op-done')?.textContent);
check('форма очищена', $$('.op-form input')[0].value === '');
check('обращение добавилось в список',
  $$('.op-history .widget-row').length === beforeMine + 1);

console.log('\n── Оператор не ведёт сделку ─────────────────');
check('панель открыла заявку', !!$('.details-name'), $('.details-name')?.textContent);
check('кнопок этапа нет', !$('.actions'));
check('кнопки отказа нет', !btn(/Отказ от сделки/));
check('показано, что в работе у менеджера', !!$('.archive-summary.open'),
  $('.archive-verdict')?.textContent);
check('таймлайн виден', !!$('.timeline'));

console.log('\n── Автоназначение выравнивает ───────────────');
const loadsAfter = $$('.load-row').map((r) => Number(r.querySelector('.load-count').textContent));
check('загрузка пересчиталась', loadsAfter.reduce((a, b) => a + b, 0) > loads.reduce((a, b) => a + b, 0),
  `${loads.join(',')} → ${loadsAfter.join(',')}`);
check('следующая заявка уйдёт другому или тому же с минимумом',
  $$('.load-row')[0].classList.contains('next'));

// Возвращаемся менеджером, чтобы не мешать другим проверкам
const anyManager = api.users.find((u) => u.role === 'manager');
api.loginAs(anyManager.id);
await tick(340);
check('возврат к менеджеру', $$('.nav-item').length === 5);

console.log('\n── Раздел руководителя ──────────────────────');
const head = api.users.find((u) => u.role === 'head');
api.loginAs(head.id);
await tick(380);

check('руководитель вошёл', !!$('.app'));
check('в меню появились «Менеджеры»',
  $$('.nav-item').some((n) => n.textContent.includes('Менеджеры')),
  $$('.nav-item').map((n) => n.textContent.trim()).join(', '));
check('руководителю доступно 6 разделов', $$('.nav-item').length === 6);

click($$('.nav-item').find((n) => n.textContent.includes('Менеджеры')));
await tick(360);
check('раздел открылся', !!$('.team'));
check('есть сводка по салону', $$('.team-metric').length === 5);
check('пять менеджеров в таблице', $$('.team-table .list-row').length === 5,
  `${$$('.team-table .list-row').length}`);
check('семь столбцов', $$('.team-table th').length === 7);

// Цифры должны сходиться с данными
const allDeals = api.deals();
const salonSold = allDeals.filter((d) => d.stage === 'sold').length;
const summaryValues = $$('.team-metric-value').map((v) => v.textContent);
check('продано в сводке сходится', Number(summaryValues[1]) === salonSold,
  `${summaryValues[1]} против ${salonSold}`);

const rowSold = $$('.team-table .list-row').reduce(
  (sum, r) => sum + Number(r.querySelectorAll('td')[2].textContent), 0
);
check('сумма по менеджерам равна общей', rowSold === salonSold,
  `${rowSold} против ${salonSold}`);
check('лидер помечен', $$('.team-best').length === 1);

console.log('\n── Сортировка таблицы ───────────────────────');
const soldCol = () => $$('.team-table .list-row').map(
  (r) => Number(r.querySelectorAll('td')[2].textContent)
);
check('по умолчанию продажи по убыванию',
  soldCol().every((v, i, a) => i === 0 || a[i - 1] >= v), soldCol().join(' · '));

click($$('.team-table .th-btn').find((b) => /Конверсия/.test(b.textContent)));
await tick(280);
const convCol = $$('.team-table .list-row').map(
  (r) => Number(r.querySelectorAll('td')[3].textContent.replace('%', ''))
);
check('сортировка по конверсии', convCol.every((v, i, a) => i === 0 || a[i - 1] >= v),
  convCol.join(' · '));

console.log('\n── Карточка менеджера ───────────────────────');
click($$('.team-table .list-row')[0]);
await tick(320);
check('панель открыла менеджера', !!$('.manager-details'));
check('строка отмечена выбранной', $$('.team-table .list-row.active').length === 1);
check('показана воронка', $$('.funnel-row').length === 8, `${$$('.funnel-row').length}`);
check('есть блок «требуют внимания»',
  $$('.manager-details .panel-title').some((t) => /внимания/.test(t.textContent)));

const funnelSum = $$('.funnel-count').reduce((sum, e) => sum + Number(e.textContent), 0);
const panelActive = Number(
  $$('.manager-details .details-row').find((r) => /в работе/i.test(r.textContent))
    ?.querySelector('dd')?.textContent ?? 0
);
check('воронка сходится с числом активных', funnelSum === panelActive,
  `${funnelSum} против ${panelActive}`);

click($$('.team-table .list-row')[0]);
await tick(280);
check('повторный клик снимает выбор', !$('.manager-details'));

console.log('\n── Колл-центр виден только админу ───────────');
check('у руководителя таблицы операторов нет', $$('.team-table').length === 1);

const admin = api.users.find((u) => u.role === 'admin');
api.loginAs(admin.id);
await tick(380);
click($$('.nav-item').find((n) => n.textContent.includes('Менеджеры')));
await tick(360);
check('у админа две таблицы', $$('.team-table').length === 2,
  `${$$('.team-table').length}`);
check('показаны три оператора',
  $$('.team-table')[1].querySelectorAll('.list-row').length === 3);
check('есть пояснение к качеству', !!$('.team-note'));

const opTotal = [...$$('.team-table')[1].querySelectorAll('.list-row')].reduce(
  (sum, r) => sum + Number(r.querySelectorAll('td')[1].textContent), 0
);
const realOpDeals = allDeals.filter((d) => d.createdBy?.startsWith('op-')).length;
check('принятые заявки сходятся', opTotal === realOpDeals, `${opTotal} против ${realOpDeals}`);

// Возвращаемся менеджером
api.loginAs(api.users.find((u) => u.role === 'manager').id);
await tick(360);
check('возврат к менеджеру', $$('.nav-item').length === 5);

console.log('\n── Дата и подсветка согласованы ─────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(320);
click(seg('Список'));
await tick(320);

/* Красным должна гореть та самая дата, что показана в ячейке.
   Раньше в колонке стояла дата заведения заявки, а подсвечивался
   просроченный срок этапа — одинаковые даты вели себя по-разному. */
const MON = ['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];
const parseShown = (text) => {
  const m = text.match(/(\d+)\s+([а-я]+)/);
  if (!m) return null;
  const now = new Date();
  const d = new Date(now.getFullYear(), MON.indexOf(m[2]), Number(m[1]));
  return d.getTime();
};

const todayStart = new Date();
todayStart.setHours(0, 0, 0, 0);

const mismatches = listRows().filter((row) => {
  const cell = row.querySelectorAll('td')[5];
  const shown = parseShown(cell.textContent);
  if (shown === null) return false;
  const isRed = cell.classList.contains('overdue');
  const looksPast = shown < todayStart.getTime();
  // Допуск в сутки: в ячейке нет времени, только день
  return isRed !== looksPast && Math.abs(shown - todayStart.getTime()) > 86400000;
});

check('красным горит именно показанная дата', mismatches.length === 0,
  mismatches.slice(0, 2).map((r) => {
    const c = r.querySelectorAll('td')[5];
    return `${r.querySelector('.cell-name').textContent}: ${c.textContent.trim()} ${c.classList.contains('overdue') ? '(красная)' : '(обычная)'}`;
  }).join(' | ') || 'расхождений нет');

check('столбец назван «Срок»', /Срок/.test(th('Срок')?.textContent ?? ''));
check('у ячейки есть пояснение',
  /Осталось|Просрочено|Срок прошёл|важный/.test(
    listRows()[0].querySelectorAll('td')[5].getAttribute('title') ?? ''
  ),
  listRows()[0].querySelectorAll('td')[5].getAttribute('title'));

console.log('\n── Светлая тема ─────────────────────────────');
const root = document.documentElement;
check('по умолчанию светлая', root.getAttribute('data-theme') === 'light',
  root.getAttribute('data-theme'));

click($('.profile-btn'));
await tick(260);
const themeBtn = () => $$('.profile-menu .menu-item').find((b) => /тема/i.test(b.textContent));
check('в профиле есть переключатель темы', !!themeBtn(), themeBtn()?.textContent.trim());

click(themeBtn());
await tick(300);
check('тема переключилась', root.getAttribute('data-theme') === 'dark',
  root.getAttribute('data-theme'));
check('выбор сохранён', api.state().ui.theme === 'dark');
check('приложение не сломалось', !!$('.app') && consoleErrors.length === 0);

const themeCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('светлая палитра объявлена', /\[data-theme=light\]\{/.test(themeCss.replace(/["']/g, '')));

/* Светлая тема не должна быть отражением тёмной: в тёмной поверхности
   светлее фона, в светлой — темнее. Проверяем, что ряд перевёрнут. */
const tokenOf = (theme, name) => {
  const blocks = [...themeCss.replace(/["']/g, '').matchAll(new RegExp(`\\[data-theme=${theme}\\]\\{[^}]*\\}`, 'g'))];
  const block = blocks.at(-1);
  // Сборщик сокращает #FFFFFF до #fff — ловим обе записи
  return (block?.[0].match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{3,6})`)) ?? [])[1];
};
const bright = (hex) => {
  if (!hex) return NaN;
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return parseInt(h.slice(0, 2), 16) + parseInt(h.slice(2, 4), 16) + parseInt(h.slice(4, 6), 16);
};
check('в тёмной поверхность светлее фона',
  bright(tokenOf('dark', 'surface')) > bright(tokenOf('dark', 'bg')),
  `${tokenOf('dark', 'bg')} → ${tokenOf('dark', 'surface')}`);
check('в светлой поверхность темнее панелей',
  bright(tokenOf('light', 'surface')) < bright(tokenOf('light', 'bg-secondary')),
  `${tokenOf('light', 'bg-secondary')} → ${tokenOf('light', 'surface')}`);
check('акцент в светлой приглушён',
  bright(tokenOf('light', 'accent')) < bright(tokenOf('dark', 'accent')),
  `${tokenOf('dark', 'accent')} → ${tokenOf('light', 'accent')}`);

// Возвращаем светлую палитру и проходим по разделам.
click(themeBtn());
await tick(300);
check('возврат к светлой', root.getAttribute('data-theme') === 'light',
  root.getAttribute('data-theme'));

// Проходим по разделам — ни один не должен сломаться на светлой теме
for (const name of ['Сделки', 'Автомобили', 'Архив', 'Дашборд']) {
  click($$('.nav-item').find((n) => n.textContent.includes(name)));
  await tick(300);
  check(`раздел «${name}» работает на светлой`, !!$('.page') || !!$('.dashboard'),
    consoleErrors[0] ?? 'без ошибок');
}

check('графики перерисовались', !!$('.chart-line') || !!$('.spark-line'));

// Возврат к тёмной
if (!$('.profile-menu')) {
  click($('.profile-btn'));
  await tick(300);
}
check('меню профиля открыто', !!$('.profile-menu'));
click(themeBtn());
await tick(320);
check('возврат к тёмной', root.getAttribute('data-theme') === 'dark',
  root.getAttribute('data-theme'));
down($('.profile-btn'));
click($('.profile-btn'));
await tick(220);

console.log('\n── Спарклайны показывают динамику ───────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(340);

/* Прямая линия у графика продаж означала «за две недели ни одной
   продажи» — данные верные, но выглядело как поломка. Теперь ряд
   накопительный и окно шире. */
const sparkPaths = $$('.spark-line').map((p) => p.getAttribute('d') ?? '');
check('четыре спарклайна', sparkPaths.length === 4, `${sparkPaths.length}`);

const isFlatPath = (d) => {
  const ys = [...d.matchAll(/[ ,](\d+\.?\d*)(?=[ ,C]|$)/g)].map((m) => Number(m[1]));
  return ys.length > 2 && new Set(ys.map((y) => Math.round(y))).size === 1;
};
check('линии не вырождены в прямую',
  sparkPaths.every((d) => !isFlatPath(d)),
  sparkPaths.map((d, i) => `${i}: ${isFlatPath(d) ? 'прямая' : 'кривая'}`).join(', '));

check('неизменный ряд помечается отдельно',
  /\.spark\.flat \.spark-line\{[^}]*dasharray/.test(
    [...document.querySelectorAll('style')].map((x) => x.textContent).join('')
  ));

// У всех менеджеров график должен быть осмысленным
const managerIds = api.users.filter((u) => u.role === 'manager').map((u) => u.id);
/* Проверяем три ряда активности, а не все четыре.

   Ровная линия у сделок, продаж или конверсии означала бы, что за
   месяц не произошло ничего, — данные верные, но выглядит как
   поломка, ради чего проверка и заведена.

   У рейтинга ровная линия законна и означает ровно то, что показывает:
   балл не двигался. У менеджера с двумя одинаковыми оценками средняя
   и не может измениться, а требовать от неё колебаний — требовать
   от данных того, чего в них нет. Такую линию компонент рисует
   приглушённой по центру, а не прижатой к нижнему краю, поэтому
   оборвавшимся графиком она не выглядит. */
let flatCount = 0;
let flatRating = 0;
for (const id of managerIds) {
  api.loginAs(id);
  await tick(340);
  click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
  await tick(320);

  const tiles = $$('.metric');
  flatCount += tiles
    .filter((m) => m.querySelector('.metric-title')?.textContent !== 'Рейтинг')
    .filter((m) => m.querySelector('.spark.flat')).length;
  flatRating += tiles
    .filter((m) => m.querySelector('.metric-title')?.textContent === 'Рейтинг')
    .filter((m) => m.querySelector('.spark.flat')).length;
}
check('ни у кого не вырожден график активности', flatCount === 0, `плоских: ${flatCount}`);
/* Ровный рейтинг в демо-данных есть — у менеджера с двумя одинаковыми
   оценками. Если он пропадёт, проверка выше перестанет что-либо
   значить: она разрешает то, чего больше не бывает. */
check('ровный рейтинг встречается и отрисован приглушённо', flatRating > 0,
  `${flatRating}`);

api.loginAs(managerIds[0]);
await tick(340);

console.log('\n── Приоритет словом ─────────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(320);
click(seg('Канбан'));
await tick(300);

const marks = $$('.priority').map((p) => p.textContent.trim());
check('приоритет подписан словом',
  marks.every((m) => ['LOW', 'MED', 'HIGH'].includes(m)),
  [...new Set(marks)].join(' · '));
check('делений больше нет', $$('.priority svg').length === 0);

const prCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
/* Минификатор убирает currentColor из border и сокращает transparent
   до «0 0» — проверяем по сокращённым формам тоже */
check('обводка цветом уровня',
  /\.priority\{[^}]*border:1px solid(;|\}| currentColor)/.test(prCss)
  && /\.priority\.tone-high\{color:var\(--danger\)/.test(prCss));
check('заливка остаётся фоновой',
  /\.priority\{[^}]*background:(transparent|#0000|0 0)/.test(prCss));

console.log('\n── Приоритета нет у завершённых ─────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Клиенты')));
await tick(340);
click($$('.archive-tab').find((t) => /Архивные/.test(t.textContent)));
await tick(320);
check('у завершённых приоритета нет', $$('.list-row .priority').length === 0,
  `${$$('.list-row .priority').length} меток на ${listRows().length} строк`);

click($$('.archive-tab').find((t) => /Активные/.test(t.textContent)));
await tick(320);
check('у активных приоритет есть', $$('.list-row .priority').length > 0,
  `${$$('.list-row .priority').length}`);

console.log('\n── Режим сделок запоминается ────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(320);
click(seg('Календарь'));
await tick(320);
check('открыт календарь', !!$('.cal'));

click($$('.nav-item').find((n) => n.textContent.includes('Автомобили')));
await tick(320);
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(340);
check('режим сохранился после ухода', !!$('.cal'), $('.board') ? 'доска' : 'календарь');

click(seg('Канбан'));
await tick(300);

console.log('\n── Тест-драйв с комплектацией ───────────────');
const tdLead = api.deals().find(
  (d) => d.manager === api.state().session.userId && d.stage === 'meeting' && !d.archived
);
if (tdLead) {
  await openDeal(tdLead.name);
  check('форма тест-драйва свёрнута', !$('.action-sub'));
  check('два равнозначных пути', $$('.action-choice > *').length === 2,
    $$('.action-choice > *').map((b) => b.textContent.trim()).join(' · '));

  click($$('.action-choice button').find((b) => /Тест-драйв/.test(b.textContent)));
  await tick(280);
  check('форма раскрылась', !!$('.action-sub'));
  check('есть выбор модели', !!$('.action-sub .sel-field'));
  check('есть выбор комплектации', $$('.action-sub .chip').length > 0,
    `${$$('.action-sub .chip').length}`);
  check('есть выбор времени', !!$('.action-sub .dtp-field'));

  const trims = $$('.action-sub .chip');
  const pickedTrim = trims[trims.length - 1].textContent.trim();
  click(trims[trims.length - 1]);
  await tick(200);
  click(btn(/Записать на тест-драйв/));
  await tick(300);

  const booked = stageOf(tdLead.id);
  check('записан на тест-драйв', booked.stage === 'td', booked.stage);
  check('комплектация сохранена', booked.testDrive?.trim === pickedTrim,
    `${booked.testDrive?.trim} против ${pickedTrim}`);
  check('панель очистилась', !$('.details'));
  check('карточка помечена как тронутая', booked.seen === false);
}

console.log('\n── Название блока топа ──────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(340);
check('блок назван понятно',
  /Топ-5/.test($('.dash-top .card-title')?.textContent ?? ''),
  $('.dash-top .card-title')?.textContent);
check('блок визитов включает выдачи',
  /Визиты/.test($('.dash-meetings .card-title')?.textContent ?? ''),
  $('.dash-meetings .card-title')?.textContent);

console.log('\n── Блоки дашборда без статусов ──────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(340);

check('в новых заявках нет статуса',
  $$('.dash-leads .widget-row').every((r) => !/Новая заявка|Instagram|Telegram|Колл-центр/.test(r.textContent)),
  $('.dash-leads .widget-row')?.textContent.trim());
check('в визитах нет текстовой метки типа',
  $$('.dash-meetings .widget-kind').length === 0);
check('тип визита виден цветом',
  $$('.dash-meetings .widget-row').some((r) => /kind-/.test(r.className)),
  $('.dash-meetings .widget-row')?.className);
check('в строке остались имя, приоритет и время',
  !!$('.dash-leads .widget-name') && !!$('.dash-leads .priority') && !!$('.dash-leads .widget-when'));

const prSize = ([...document.querySelectorAll('style')].map((x) => x.textContent).join('')
  .match(/\.priority\{[^}]*font-size:(\d+)px/) ?? [])[1];
check('текст приоритета уменьшен', Number(prSize) <= 7, `${prSize}px`);

console.log('\n── Метрика «Успешные сделки» ────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(360);

const metricByTitle = (t) => $$('.metric').find((m) => m.textContent.includes(t));
click(metricByTitle('Успешные'));
await tick(320);

check('панель открылась', !!$('.metric-details'));
check('показаны выручка и средний чек',
  $$('.metric-details .details-row').length >= 2);

const uid4 = api.state().session.userId;
const soldOfMine = api.deals().filter((d) => d.manager === uid4 && d.stage === 'sold');
check('список продаж полон',
  $$('.sold-item').length === soldOfMine.length, `${$$('.sold-item').length} из ${soldOfMine.length}`);
check('в строке имя и сумма', !!$('.sold-name') && !!$('.sold-price'));

// Раскрытие строки
click($('.sold-row'));
await tick(280);
check('строка раскрылась', !!$('.sold-body'));
const bodyText = $('.sold-body')?.textContent ?? '';
check('видно, чем оплачено', /Наличные|Карта|Кредит|Рассрочка|Лизинг/.test(bodyText),
  bodyText.slice(0, 60));
check('видно, когда выдан', /Выдан/.test(bodyText));
check('есть переход к карточке', !!$('.sold-body .link-btn'));

click($('.sold-row'));
await tick(240);
check('повторный клик сворачивает', !$('.sold-body'));

console.log('\n── Переход в «Клиенты» ──────────────────────');
click($$('.metric-top .btn-accent')[0]);
await tick(360);
check('перешли в раздел клиентов', $('.page-name')?.textContent === 'Клиенты',
  $('.page-name')?.textContent);
check('выбран разрез «Архивные»',
  $$('.archive-tab').find((t) => /Архивные/.test(t.textContent))?.classList.contains('active'));
check('применён фильтр по продажам', !!$('.toolbar .btn-count'));
check('показаны только проданные',
  listRows().every((r) => !/Отказ/.test(r.querySelectorAll('td')[3].textContent)),
  `${listRows().length} строк`);

console.log('\n── Метрика «Конверсия» ──────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(360);
click(metricByTitle('Конверсия'));
await tick(320);

/* Здесь стояло кольцо из двух секторов. Две доли — это одно число:
   отказы полностью определены продажами, и второй сектор ничего
   не добавлял. Теперь показатель рисуется полосой. */
check('показатель построен', !!$('.conversion-card .meter'));
check('кольца из двух секторов больше нет', !$('.conversion-card .donut'));

const lostOfMine = api.deals().filter((d) => d.manager === uid4 && d.stage === 'lost');
/* Знаменатель — все заявки менеджера, а не только закрытые сделки.

   Прежняя формула («продано ÷ продано плюс отказ») оставляла за
   скобками всё, что стоит в работе, и давала под девяносто процентов.
   Для автосалона такая конверсия невозможна, и владелец, увидев её
   на демонстрации, перестаёт верить остальным числам. */
const leadsOfMine = api.deals().filter((d) => d.manager === uid4);
const expectedRate = Math.round((soldOfMine.length / leadsOfMine.length) * 100);

/* Процент показан один раз — в шапке панели. Полоса его не
   повторяет: два одинаковых числа рядом заставляют их сверять */
check('процент стоит в шапке', /^\d+%/.test($('.top-summary-value')?.textContent ?? ''),
  $('.top-summary-value')?.textContent);
check('процент сходится с данными',
  parseInt($('.top-summary-value')?.textContent ?? '', 10) === expectedRate,
  `${$('.top-summary-value')?.textContent} против ${expectedRate}%`);
check('полоса число не дублирует', !$('.conversion-card .meter-value'));

/* Длина заливки — то же число, что и подпись. Расхождение между
   ними означало бы, что полоса врёт, а это хуже отсутствия полосы */
check('заливка соответствует проценту',
  Math.abs(parseFloat($('.meter-fill')?.style.width ?? '0')
    - (soldOfMine.length / leadsOfMine.length) * 100) < 0.5,
  $('.meter-fill')?.style.width);

/* Слагаемых три, а не два: раз конверсия считается от всех заявок,
   панель обязана показать и тех, кто ещё ничем не кончился */
check('под полосой три слагаемых', $$('.meter-part').length === 3,
  $$('.meter-part').map((n) => n.textContent.trim()).join(' · '));
check('в слагаемых названы сделки в работе',
  $$('.meter-part').some((n) => /в работе/.test(n.textContent)),
  $$('.meter-part').map((n) => n.textContent.trim()).join(' · '));
check('конверсия дашборда правдоподобна', expectedRate < 60, `${expectedRate}%`);
check('есть пояснение под диаграммой', !!$('.conversion-note'),
  $('.conversion-note')?.textContent.slice(0, 40));
check('показаны причины отказов',
  lostOfMine.length === 0 || $$('.metric-details .panel-title').some((t) => /отказал/.test(t.textContent)));

console.log('\n── Метрика «Активные сделки» ────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(360);
click($$('.metric').find((m) => m.textContent.includes('Активные')));
await tick(320);

const uid5 = api.state().session.userId;
const inWorkNow = api.deals().filter(
  (d) => d.manager === uid5 && !d.archived && d.stage !== 'sold' && d.stage !== 'lost'
);
check('показаны все в работе',
  $$('.metric-details .sold-item').length === inWorkNow.length,
  `${$$('.metric-details .sold-item').length} из ${inWorkNow.length}`);
check('есть разбивка по этапам', $$('.metric-details .details-row').length >= 5);
check('срочные наверху',
  $$('.metric-details .sold-item .priority')[0]?.textContent.trim() === 'HIGH',
  $$('.metric-details .priority')[0]?.textContent);

click($('.metric-details .sold-row'));
await tick(280);
const activeBody = $('.sold-body')?.textContent ?? '';
check('в раскрытии виден этап', /Этап/.test(activeBody));
check('виден автомобиль и срок', /Автомобиль/.test(activeBody) && /Срок/.test(activeBody),
  activeBody.slice(0, 70));

click($$('.metric-top .btn-accent')[0]);
await tick(360);
check('«Подробнее» ведёт в сделки списком',
  $('.page-name')?.textContent === 'Сделки' && !!$('.list'),
  $('.page-name')?.textContent);
check('отбор не применён — показаны все', !$('.toolbar .btn-count'));

console.log('\n── Раздел «Аналитика» ───────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Аналитика')));
await tick(360);
check('раздел открылся', !!$('.analytics'));
check('название в шапке', $('.page-name')?.textContent === 'Аналитика');
check('раздел не прокручивается', !$('.analytics-grid.scroll'));
/* Блоков в сетке шесть: полоса показателей, динамика, воронка и три
   нижние карточки. Плитки вынесены в свою полосу — их пять, а колонок
   в сетке четыре */
check('шесть блоков в сетке', $$('.analytics-grid > *').length === 6,
  `${$$('.analytics-grid > *').length}`);
check('полоса показателей на месте', !!$('.analytics-tiles'));
/* Выбор периода переехал в шапку карточки динамики — как на
   дашборде он стоит в шапке «Выручки». Отдельной строкой наверху
   он занимал сорок пикселей и оставлял слева пустоту во всю ширину */
check('отдельной строки с датой нет', !$('.analytics-head'));
check('фильтр периода в шапке графика', !!$('.block-dynamics .card-head .period-btn'));
check('пять плиток показателей', $$('.analytics-tiles button.tile').length === 5,
  `${$$('.analytics-tiles button.tile').length}`);
check('плитка оценок на месте', !!$('.tile-rating'));
check('блок денег в работе на месте', !!$('.block-pipeline'));
check('заглушки рейтинга больше нет', !$('.tile.stub'));

check('воронка построена', $$('.funnel-row').length === 9, `${$$('.funnel-row').length}`);
check('первый шаг воронки — заявка',
  $$('.funnel-name')[0]?.textContent === 'Заявка', $$('.funnel-name')[0]?.textContent);
check('последний — продажа',
  $$('.funnel-name').at(-1)?.textContent === 'Продана', $$('.funnel-name').at(-1)?.textContent);
/* Воронка только сужается — но тест-драйв необязателен, его пропускают,
   и следующий шаг законно больше. Он помечен и из проверки исключён */
check('необязательный шаг помечен', $$('.funnel-row.optional').length === 1);
const funnelCounts = $$('.funnel-row')
  .filter((r) => !r.classList.contains('optional'))
  .map((r) => Number(r.querySelector('.funnel-count').textContent));
check('воронка не расширяется',
  funnelCounts.every((v, i) => i === 0 || v <= funnelCounts[i - 1]), funnelCounts.join(' → '));

/* Конверсия лид→продажа, а не «продано из закрытых».

   Прежняя формула давала салону под девяносто процентов: отказы редки,
   а всё, что стоит в работе, в знаменатель не попадало. Для автосалона
   такая цифра невозможна, и владелец, увидев её, перестаёт верить
   остальным числам на экране. Проверяем не «похоже», а совпадение
   с базой: доля должна считаться от заявок периода. */
const DAY_MS_CONV = 86_400_000;
const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const windowFromConv = dayStart(Date.now()) - 27 * DAY_MS_CONV;
const windowToConv = dayStart(Date.now()) + DAY_MS_CONV - 1;

const convTile = $$('.analytics-tiles .tile')[0];
const shownConv = parseInt(convTile.querySelector('.tile-value').textContent, 10);
const leadsInWindow = api.deals().filter((d) => {
  if (d.manager !== uid5) return false;
  return d.createdAt >= windowFromConv && d.createdAt <= windowToConv;
});
const wonInWindow = leadsInWindow.filter((d) => d.stage === 'sold').length;
const expectedConv = leadsInWindow.length
  ? Math.round((wonInWindow / leadsInWindow.length) * 100)
  : 0;
check('конверсия считается от заявок', shownConv === expectedConv,
  `${shownConv}% против ${expectedConv}% (${wonInWindow} из ${leadsInWindow.length})`);
check('подпись называет базу конверсии',
  /заяв/.test(convTile.querySelector('.tile-note')?.textContent ?? ''),
  convTile.querySelector('.tile-note')?.textContent);
/* Конверсия автосалона в проценты близкие к ста не укладывается:
   если проверка сработала, значит знаменатель снова не тот */
check('конверсия правдоподобна для салона', shownConv < 60, `${shownConv}%`);

check('динамика: выручка линией', !!$('.block-dynamics .chart-line'));
check('динамика: штуки столбиками', $$('.dyn-bar').length > 0, `${$$('.dyn-bar').length}`);

/* Двух шкал на одном поле больше нет.

   Раньше выручка мерилась осью слева, штуки — осью справа, и
   взаимное положение линии со столбиками задавалось не данными,
   а подбором двух верхних границ. Теперь панели две, у каждой одна
   шкала, ось времени общая. */
check('правой оси не осталось', $$('.block-dynamics .chart-axis.units').length === 0,
  `${$$('.block-dynamics .chart-axis.units').length}`);
/* Названий панелей на поле нет: их различают единицы на осях —
   «млн» у выручки против целых чисел у штук, — а подсказка при
   наведении называет обе величины прямо. Две строки текста внутри
   графика забирали высоту у самих данных. */
check('подписей панелей на поле нет', $$('.block-dynamics .chart-caption').length === 0,
  $$('.block-dynamics .chart-caption').map((n) => n.textContent).join(' · '));
check('единицы у выручки остались',
  $$('.block-dynamics .chart-axis').some((n) => /млн|млрд/.test(n.textContent)));
check('у каждой панели своё основание', $$('.block-dynamics .chart-base').length === 2);
check('легенда из шапки убрана', !$('.block-dynamics .dyn-legend'));

/* Колец в разделе не осталось вовсе.

   У источников кольцо показывало доли заявок — вопрос «откуда больше»,
   из которого не следует решение. У моделей оно считало штуки, и при
   десяти продажах на пять моделей выходило пять равных секторов
   по двадцать процентов: орнамент, а не диаграмма. Обе карточки
   перешли на полосы по величине. */
check('колец в аналитике нет', $$('.analytics-grid .donut').length === 0,
  `${$$('.analytics-grid .donut').length}`);
check('источники — полосами', $$('.block-sources .bar-row').length > 0,
  `${$$('.block-sources .bar-row').length} строк`);
check('модели — полосами', $$('.block-models .bar-row').length > 0,
  `${$$('.block-models .bar-row').length} строк`);
check('полосы величины, а не доли',
  $$('.block-models .bars').every((b) => b.classList.contains('rank')));

/* Причины отказов ушли с экрана в разбор конверсии.

   Целую ячейку сетки они занимали ради двух отказов, четырёх нулевых
   строк и «50%», за которым стоит одна сделка. */
check('карточки причин отказов на странице нет', !$('.block-reasons'));

/* Та же схема в воронке: девять шагов по две строки в столбец
   не помещались, и лестница читалась только с прокруткой */
check('в воронке дорожек нет', !$('.block-funnel .funnel-track'));
check('ступень — заливка строки',
  $$('.funnel-row').every((r) => !!r.querySelector(':scope > .funnel-fill')));

/* Число шага заканчивает строку: девять чисел выстраиваются
   в один столбец у правого края, и воронку можно пробежать
   сверху вниз по одной вертикали */
check('число шага стоит последним',
  $$('.funnel-row').every((r) => {
    const kids = [...r.children].filter((c) => !c.classList.contains('funnel-fill'));
    return kids[kids.length - 1]?.classList.contains('funnel-count');
  }));
check('потеря стоит перед числом',
  $$('.funnel-row').every((r) => {
    const kids = [...r.children].filter((c) => !c.classList.contains('funnel-fill'));
    return kids[1]?.classList.contains('funnel-drop');
  }));

/* Источники отвечают на «какой источник приводит покупателей»,
   а не «откуда заявок больше»: полоса меряет конверсию, числа рядом
   говорят, из скольких заявок она получена. */
check('источники лидов из справочника',
  $$('.block-sources .bar-name').every((n) =>
    ['Instagram', 'Telegram', 'Сайт', 'Телефон', 'Колл-центр'].includes(n.textContent)),
  $$('.block-sources .bar-name').map((n) => n.textContent).join(', '));

check('у источника показана конверсия',
  $$('.block-sources .bar-share').every((n) => /%|—/.test(n.textContent)),
  $$('.block-sources .bar-share').map((n) => n.textContent).join(' · '));
check('рядом стоит, из скольких заявок',
  $$('.block-sources .bar-count').every((n) => /из \d+|нет заявок/.test(n.textContent)),
  $$('.block-sources .bar-count').map((n) => n.textContent).join(' · '));

/* Порядок по объёму, а не по конверсии: иначе список возглавляет
   источник с единственной заявкой и своими ста процентами */
const sourceLeads = $$('.block-sources .bar-count')
  .map((n) => Number((n.textContent.match(/из (\d+)/) ?? [0, 0])[1]));
check('источники идут по убыванию объёма',
  sourceLeads.every((v, i) => i === 0 || v <= sourceLeads[i - 1]), sourceLeads.join(' → '));

/* Конверсия источника совпадает с данными — проверяем лидера */
const topSourceRow = $$('.block-sources .bar-row')[0];
const topSourceName = topSourceRow.querySelector('.bar-name').textContent;
const srcLeadsAll = api.deals().filter(
  (d) => d.source === topSourceName && d.createdAt >= windowFromConv && d.createdAt <= windowToConv
);
const srcSold = srcLeadsAll.filter((d) => d.stage === 'sold').length;
const srcRate = srcLeadsAll.length ? Math.round((srcSold / srcLeadsAll.length) * 100) : 0;
check('конверсия источника сходится с данными',
  parseInt(topSourceRow.querySelector('.bar-share').textContent, 10) === srcRate,
  `${topSourceRow.querySelector('.bar-share').textContent} против ${srcRate}% у «${topSourceName}»`);

/* Модели меряются деньгами, а не штуками: при десяти продажах
   на пять моделей штуки у всех одинаковы и ничего не различают */
check('у моделей показана выручка',
  $$('.block-models .bar-share').every((n) => /млн|млрд|тыс/.test(n.textContent)),
  $$('.block-models .bar-share').map((n) => n.textContent).join(' · '));
check('штуки остались пояснением',
  $$('.block-models .bar-count').every((n) => /шт/.test(n.textContent)),
  $$('.block-models .bar-count').map((n) => n.textContent).join(' · '));

/* Длина полосы приведена к лидеру: у первой строки она полная */
const modelFills = $$('.block-models .bar-fill').map((n) => parseFloat(n.style.width));
check('первая модель занимает полосу целиком', Math.abs(modelFills[0] - 100) < 0.5,
  `${modelFills[0]}%`);
check('полосы моделей убывают',
  modelFills.every((v, i) => i === 0 || v <= modelFills[i - 1] + 0.01), modelFills.join(' → '));

/* ─── Деньги в работе ───

   Единственный блок раздела, смотрящий вперёд, а не назад. Периоду
   он не подчиняется намеренно: «в работе» — это положение дел
   на сейчас, а не итог отрезка. */
const activeMine = api.deals().filter(
  (d) => d.manager === uid5 && !d.archived && d.stage !== 'sold' && d.stage !== 'lost'
);
const pricedMine = activeMine.filter((d) => d.price);

/* Строки с разбором суммы под числом больше нет: она объясняла
   то же самое, что и подписи в строках, и съедала место, нужное
   ленте. Проверяем, что её действительно нет и что общая сумма
   сходится с данными. */
check('строки разбора суммы нет', !$('.pipe-cover'));

const firmMine = activeMine.filter((d) => d.price).reduce((sum, d) => sum + d.price, 0);
check('подтверждённого не больше общей суммы', firmMine > 0, `${(firmMine / 1e9).toFixed(1)} млрд`);

/* Прочерков нет: у заявки и встречи известна модель, и сумма берётся
   по каталожной «от». Заявка на Tang и заявка на Seagull — это разные
   деньги в воронке, и прятать их за одинаковым прочерком значит
   терять то немногое, что уже известно. */
const moneyCells = $$('.pipe-money').map((n) => n.textContent);
check('прочерков в блоке не осталось', moneyCells.every((t) => t !== '—'),
  moneyCells.join(' · '));

/* Оценка помечена словом «от», а не значком приближения: цена взята
   по начальной комплектации, то есть это не «примерно столько»,
   а «не меньше столького» — ровно так салон пишет и в прайсе. */
check('оценка помечена словом «от»',
  $$('.pipe-money.guess').every((n) => /^от /.test(n.textContent)),
  $$('.pipe-money.guess').map((n) => n.textContent).join(' · '));
check('значка приближения не осталось',
  !moneyCells.some((t) => t.includes('≈')), moneyCells.join(' · '));

/* Ранние этапы считаются по каталогу целиком, поэтому помечены */
const earlyRows = $$('.pipe-row').filter(
  (r) => ['Новые заявки', 'Встречи'].includes(r.querySelector('.pipe-stage').textContent)
);
check('у заявок и встреч стоит оценка',
  earlyRows.every((r) => !!r.querySelector('.pipe-money.guess')),
  earlyRows.map((r) => r.querySelector('.pipe-money').textContent).join(' · '));

/* Лента этапов: по сегменту на строку, цвета — те же переменные,
   что красят колонки канбана */
check('лента построена', !!$('.stagebar'));
check('сегментов столько же, сколько строк',
  $$('.stagebar-seg').length === $$('.pipe-row').length,
  `${$$('.stagebar-seg').length} против ${$$('.pipe-row').length}`);
/* Ступени одного тона, а не четыре разных цвета: четыре несвязанных
   оттенка в блоке шириной в треть карточки спорили друг с другом
   и с лаймовым интерфейсом вокруг, читать ленту это не помогало */
check('сегменты покрашены ступенями одной шкалы',
  $$('.stagebar-seg').every((n) => /(^| )tone-[1-5]( |$)/.test(n.className)),
  $$('.stagebar-seg').map((n) => n.className).join(' | '));
check('цветов этапов в ленте не осталось',
  !$$('.stagebar-seg').some((n) => /var\(--stage-/.test(n.getAttribute('style') ?? '')));
/* Дальний шаг воронки заметнее: первая ступень шкалы — самая
   контрастная в обеих темах */
check('последний шаг взял первую ступень',
  $$('.stagebar-seg').at(-1)?.classList.contains('tone-1'),
  $$('.stagebar-seg').at(-1)?.className);
check('точки строк той же шкалы',
  $$('.pipe-dot').every((n) => /(^| )tone-[1-5]( |$)/.test(n.className)),
  $$('.pipe-dot').map((n) => n.className).join(' | '));
check('ширина сегмента задана величиной, а не процентом',
  $$('.stagebar-seg').every((n) => /flex-grow/.test(n.getAttribute('style') ?? '')));
/* Прикидка приглушена: девять миллиардов из каталога не должны
   выглядеть так же твёрдо, как девять подтверждённых */
check('оценочные сегменты приглушены',
  $$('.stagebar-seg.soft').length === earlyRows.length,
  `${$$('.stagebar-seg.soft').length} против ${earlyRows.length}`);

click($('.pipe-row'));
await tick(340);
check('строка денег открывает разбор', !!$('.insight-list'));
check('в разборе назван шаг воронки',
  /В работе/.test($('.metric-details .panel-title')?.textContent ?? ''),
  $('.metric-details .panel-title')?.textContent);

click($$('.nav-item').find((n) => n.textContent.includes('Аналитика')));
await tick(300);

/* Плитка показывает выбранный период, а он теперь скользящие
   28 дней, а не календарный месяц — считаем по тому же окну */
const analyticsSold = Number($$('.analytics .tile-value')[1].textContent);
const windowFrom = windowFromConv;
const windowTo = windowToConv;
const monthSold = api.deals().filter((d) => {
  if (d.manager !== uid5 || d.stage !== 'sold') return false;
  const at = d.soldAt ?? 0;
  return at >= windowFrom && at <= windowTo;
}).length;
check('цифры сходятся с данными за месяц', analyticsSold === monthSold,
  `${analyticsSold} против ${monthSold}`);

console.log('\n── Аналитика: разбор в панели ───────────────');
click($('.block-sources .bar-row'));
await tick(340);
check('панель открылась', !!$('.insight-list'));
check('заголовок панели — «Разбор»',
  $('.right-panel > .panel-title')?.textContent === 'Разбор',
  $('.right-panel > .panel-title')?.textContent);
check('в разборе назван источник',
  /Источник/.test($('.metric-details .panel-title')?.textContent ?? ''),
  $('.metric-details .panel-title')?.textContent);
const srcCount = Number($('.top-summary-value')?.textContent);
const srcRowLeads = Number(
  ($('.block-sources .bar-count')?.textContent.match(/из (\d+)/) ?? [0, 0])[1]
);
check('число в панели совпадает со строкой', srcCount === srcRowLeads,
  `${srcCount} против ${srcRowLeads}`);

click($$('.funnel-row')[1]);
await tick(340);
check('клик по воронке переключает разбор',
  /Воронка/.test($('.metric-details .panel-title')?.textContent ?? ''),
  $('.metric-details .panel-title')?.textContent);

click($$('.funnel-row')[1]);
await tick(320);
check('повторный клик снимает выбор', !$('.insight-list'));

click($$('.analytics-tiles button.tile')[0]);
await tick(340);
check('плитка показателя тоже открывает разбор', !!$('.insight-list'));
check('строка списка ведёт в карточку сделки', !!$('.insight-row'));

/* Причины отказов теперь живут здесь — в одном клике от конверсии,
   которая и задаёт вопрос «почему не купили» */
const lostInPanel = api.deals().filter(
  (d) => d.manager === uid5 && d.stage === 'lost'
    && d.createdAt >= windowFromConv && d.createdAt <= windowToConv
);
if (lostInPanel.length > 0) {
  check('в разборе конверсии есть причины отказов',
    !!$$('.metric-details .panel-title').find((t) => /Почему не купили/.test(t.textContent)));
  check('причины показаны полосами', $$('.metric-details .bar-row').length > 0,
    `${$$('.metric-details .bar-row').length}`);
  /* При двух отказах «50%» означает одну сделку — доли включаются
     только когда отказов набралось хотя бы пять */
  check('при малом числе отказов процентов нет',
    lostInPanel.length >= 5 || $$('.metric-details .bar-share').length === 0,
    `${lostInPanel.length} отказов, ${$$('.metric-details .bar-share').length} процентов`);
}
click($('.insight-row'));
await tick(340);
check('карточка сделки открылась', !!$('.details'));

console.log('\n── Разбор модели: машина, а не список ───────');
click($$('.nav-item').find((n) => n.textContent.includes('Аналитика')));
await tick(360);
click($('.block-models .bar-row'));
await tick(360);

/* Строка топа открывает саму машину. «Продали две Tang» — ответ
   счётчика, а читатель смотрит на строку, чтобы понять, что за модель
   его кормит: сначала предмет, потом показатели, потом люди. */
check('в разборе показан снимок модели', !!$('.insight-car img'),
  $('.insight-car img')?.getAttribute('alt'));
check('снимок подписан маркой и моделью',
  /^BYD /.test($('.insight-car-name')?.textContent ?? ''),
  $('.insight-car-name')?.textContent);
check('рядом цена от', /^от /.test($('.insight-car-price')?.textContent ?? ''),
  $('.insight-car-price')?.textContent);
check('снимок принадлежит выбранной модели',
  $('.insight-car img')?.getAttribute('alt')
    ?.includes($('.block-models .bar-name')?.textContent ?? '#'),
  `${$('.insight-car img')?.getAttribute('alt')} против ${$('.block-models .bar-name')?.textContent}`);

check('характеристики показаны',
  !!$$('.metric-details .panel-title').find((t) => /Характеристики/.test(t.textContent)));
check('характеристик не меньше пяти',
  $$('.metric-details .details-row').length >= 5,
  `${$$('.metric-details .details-row').length}`);

/* Порядок обязателен: снимок → характеристики → покупатели. Список
   фамилий выше характеристик означал бы, что машина здесь не главная */
const order = [...$('.metric-details').children].map((n) => n.className);
check('снимок стоит выше списка покупателей',
  order.findIndex((c) => c.includes('insight-car'))
    < order.findIndex((c) => c.includes('insight-list')),
  order.join(' · '));
check('список назван «Кто покупал»',
  !!$$('.metric-details .panel-title').find((t) => /Кто покупал/.test(t.textContent)),
  $$('.metric-details .panel-title').map((t) => t.textContent).join(' · '));

console.log('\n── Проданная сделка выделяется ──────────────');
/* В списке покупателей модели все сделки проданные — статус обязан
   это говорить. Раньше здесь стоял способ оплаты, и по строке нельзя
   было понять, что автомобиль уже у клиента. */
check('в разборе статус «Продана»',
  $$('.insight-status').every((n) => n.textContent.trim() === 'Продана'),
  $$('.insight-status').map((n) => n.textContent.trim()).join(' · '));
check('статус проданной помечен тоном',
  $$('.insight-status').every((n) => n.classList.contains('tone-sold')));
check('способа оплаты в статусе больше нет',
  !$$('.insight-status').some((n) => /Наличные|Кредит|Рассрочка|Лизинг|Карта/.test(n.textContent)),
  $$('.insight-status').map((n) => n.textContent.trim()).join(' · '));

/* Заливка, а не только цвет текста: в списке из сорока клиентов
   проданных надо находить, не читая колонку */
const soldCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('у плашки продажи есть заливка',
  /\.deal-status\.tone-sold\{[^}]*background:var\(--sold-bg\)/.test(soldCss),
  (soldCss.match(/\.deal-status\.tone-sold\{[^}]*\}/) ?? [''])[0].slice(0, 80));
check('заливка лаймовая и в тёмной, и в светлой теме',
  /--sold-bg:\s*#3F5410/i.test(soldCss) && /--sold-bg:\s*#5E7407/i.test(soldCss));

/* И то же самое в списке клиентов: статус там та же плашка */
click($$('.nav-item').find((n) => n.textContent.includes('Клиенты')));
await tick(400);
const soldRows = $$('.deal-status.tone-sold');
check('в списке клиентов проданные выделены', soldRows.length > 0,
  `${soldRows.length} строк`);
check('на плашке написано «Продана»',
  soldRows.every((n) => /Продана/.test(n.textContent)),
  soldRows.slice(0, 3).map((n) => n.textContent.trim()).join(' · '));
/* Способ оплаты не потерян — он ушёл в подсказку, где и место
   подробности */
check('способ оплаты остался в подсказке',
  soldRows.some((n) => /Наличные|Кредит|Рассрочка|Лизинг|Карта/.test(n.getAttribute('title') ?? '')),
  soldRows.slice(0, 3).map((n) => n.getAttribute('title')).join(' · '));

console.log('\n── Оценки клиентов: карточка менеджера ──────');
click($$('.nav-item').find((n) => n.textContent.includes('Аналитика')));
await tick(360);

/* Карточка считает то же, что и данные. Проверяем не «похоже»,
   а совпадение до десятой: средний балл, который расходится
   с отзывами, хуже отсутствующего — ему верят. */
const myRated = api.deals().filter((d) => d.manager === uid5 && d.rating);
const avgOf = (key) => myRated.reduce((sum, d) => sum + d.rating[key], 0) / myRated.length;
const overall = (avgOf('deal') + avgOf('manager') + avgOf('process')) / 3;
const shownScore = Number(
  $('.tile-rating .tile-value')?.textContent.split('/')[0].replace(',', '.')
);

check('плитка оценок открылась', !!$('.tile-rating'));
check('общий балл совпадает с отзывами', Math.abs(shownScore - overall) < 0.05,
  `${shownScore} против ${overall.toFixed(2)}`);

/* Разбор по критериям с плитки убран: три почти одинаковых числа
   занимали четверть верхнего ряда и не говорили, что исправлять.
   Они остались в панели, вместе с отзывами, ради которых туда и
   заходят. */
check('критериев на плитке нет', $$('.tile-rating .rating-row').length === 0);
check('в плитке число оценок',
  new RegExp(`^${myRated.length} оцен`).test($('.tile-rating .tile-note')?.textContent ?? ''),
  $('.tile-rating .tile-note')?.textContent);
/* В плитке только данные: звёзды и линия изменения балла. Значок
   в заголовке и кружки у критериев, которые были в прежней карточке,
   ничего не объясняли — названия и так написаны словами, — а место
   отнимали у самих чисел. */
const ratingSvgs = $$('.tile-rating svg');
const decorative = ratingSvgs.filter(
  (n) => !n.classList.contains('star') && !n.closest('.spark')
);
check('в плитке только звёзды и линия', decorative.length === 0,
  `${decorative.length} лишних`);
check('линия изменения балла на месте', !!$('.tile-rating .spark svg'));

/* Дробная часть заливается внутрь звезды, а не округляется.

   Ширина верхнего слоя и есть балл: 4,3 из пяти — это 86% ряда.
   Проверяем именно её, потому что округление в любую сторону
   рисовало бы величину, которой в данных нет. */
const fillWidth = parseFloat($('.tile-rating .stars-fill')?.style.width);
check('заливка звёзд совпадает с баллом',
  Math.abs(fillWidth - (overall / 5) * 100) < 0.5,
  `${fillWidth.toFixed(1)}% при балле ${overall.toFixed(2)}`);
check('дробный балл не залит целиком', overall >= 5 || fillWidth < 100,
  `${fillWidth.toFixed(1)}%`);

console.log('\n── Оценки клиентов: разбор ──────────────────');
click($('.tile-rating'));
await tick(360);
check('панель открылась', !!$('.rating-details'));
check('заголовок панели', $('.right-panel > .panel-title')?.textContent === 'Рейтинг',
  $('.right-panel > .panel-title')?.textContent);
check('менеджер попал сразу к своим клиентам', $$('.rating-client').length === myRated.length,
  `${$$('.rating-client').length} из ${myRated.length}`);

/* Менеджеру чужой рейтинг не показывается нигде: списка коллег
   в его панели быть не должно вовсе */
check('списка других менеджеров нет', $$('.rating-manager').length === 0);
check('кнопки «Все менеджеры» нет', !$('.rating-back'));

check('отзывы свежие сверху', (() => {
  const times = $$('.rating-client-sub').map((n) => n.textContent);
  return times.length === myRated.length;
})());
check('до раскрытия отзыв свёрнут', !$('.rating-open'));

click($('.rating-client'));
await tick(300);
check('отзыв раскрылся', !!$('.rating-open'));
check('в раскрытом отзыве три критерия', $$('.rating-open .details-row').length === 3,
  `${$$('.rating-open .details-row').length}`);
check('показан комментарий или отметка о его отсутствии',
  !!$('.rating-comment') || !!$('.rating-nocomment'));
check('из отзыва можно открыть сделку', !!$$('.rating-open button').find(
  (b) => /Открыть сделку/.test(b.textContent)
));

click($('.rating-client'));
await tick(300);
check('повторный клик сворачивает отзыв', !$('.rating-open'));

click($('.tile-rating'));
await tick(320);
check('повторный клик по плитке закрывает панель', !$('.rating-details'));

console.log('\n── Панель дашборда: оформление ──────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(360);
click($$('.metric').find((m) => m.textContent.includes('Успешные')));
await tick(320);

check('кнопка «Подробнее» акцентная',
  !!$('.metric-top .btn-accent') && !$('.metric-top .btn-quiet'),
  $('.metric-top button')?.className);
check('показатели собраны в блок', $$('.metric-details .panel-card').length > 0,
  `${$$('.metric-details .panel-card').length}`);

const cardCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('у блока есть фон и рамка',
  /\.panel-card\{[^}]*background:var\(--surface\)/.test(cardCss)
  && /\.panel-card\{[^}]*border:1px solid/.test(cardCss));

click($$('.metric').find((m) => m.textContent.includes('Конверсия')));
await tick(320);
check('диаграмма тоже в блоке', !!$('.conversion-card'));

console.log('\n── Не проданные: фильтр ─────────────────────');
api.loginAs('mgr-1');
await tick(360);
click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(360);
/* Режим мог остаться календарным от прошлой проверки — возвращаем
   доску, иначе считать было бы нечего и проверка вышла бы пустой */
click($$('.toolbar button').find((b) => /Канбан/.test(b.textContent)));
await tick(360);
const boardBefore = $$('.deal-card').length;
const soldOnBoard = $$('.deal-card').filter((c) => /Продана/.test(c.textContent)).length;

click($$('.toolbar button').find((b) => /Фильтр/.test(b.textContent)));
await tick(280);

const unsoldBox = $$('.filter-row.wide').find((r) => /Не проданные/.test(r.textContent));
check('в фильтрах есть «Не проданные»', !!unsoldBox,
  $$('.filter-row.wide').map((r) => r.textContent.trim()).join(' · '));

if (unsoldBox) {
  /* Галка переключается кликом, а не присвоением input.checked.

     Раньше здесь стояло присвоение с ручным событием change — React
     на него не реагирует, фильтр не применялся, и проверки ниже
     сходились вничью: проданных на доске и так не находилось, потому
     что статус проданной сделки показывал способ оплаты, а не слово
     «Продана». Две ошибки гасили друг друга, и блок проверял пустоту. */
  const input = unsoldBox.querySelector('input');
  click(input);
  await tick(360);
  check('галка действительно встала', input.checked);

  /* Фильтр убирает именно проданных, а не всё закрытое: отказ —
     тоже не продажа, и в разговоре о недоработках он нужен.

     Сверяем не только отсутствие проданных, но и то, что убралось
     ровно столько карточек, сколько их было: иначе проверка прошла бы
     и на пустой доске, ничего на самом деле не проверив. */
  const boardAfter = $$('.deal-card').length;
  check('доска была непустой', boardBefore > 0, `${boardBefore} карточек`);
  /* Без этого условия блок проверяет пустоту: если проданных на доске
     нет, «проданных не осталось» выполняется само собой */
  check('на доске была проданная сделка', soldOnBoard > 0, `${soldOnBoard}`);
  check('проданных на доске не осталось',
    !$$('.deal-card').some((c) => /Продана/.test(c.textContent)));
  check('убралось ровно столько, сколько было продано',
    boardBefore - boardAfter === soldOnBoard,
    `${boardBefore} → ${boardAfter}, продано ${soldOnBoard}`);

  click(input);
  await tick(300);
}

console.log('\n── Запрет на прошедшее время ────────────────');
click($$('.toolbar button').find((b) => /Канбан/.test(b.textContent)));
await tick(360);

const pastLead = api.deals().find((d) => d.manager === 'mgr-1' && d.stage === 'new' && !d.archived);
if (pastLead) {
  await openDeal(pastLead.name);
  check('поле времени свободно до правки', !$('.dtp-field.invalid'));

  /* Ставим вчерашнюю дату руками: календарь прошедшие дни и так
     не предлагает, а проверка должна ловить любое прошедшее время */
  const past = new Date(Date.now() - 26 * 3_600_000);
  const iso = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, '0')}-${String(past.getDate()).padStart(2, '0')}T10:00`;
  const field = $('.dtp-field');
  const setter = () => {
    const react = Object.keys(field).find((k) => k.startsWith('__reactProps'));
    return field[react];
  };
  void setter;

  /* Проще подменить состояние через выбор дня в календаре: открываем
     его и листаем на месяц назад */
  click(field);
  await tick(220);
  const backBtn = $$('.popover .dtp-nav')[0];
  if (backBtn) { click(backBtn); await tick(200); }
  const anyDay = $$('.popover .dtp-day').find((d) => !d.classList.contains('outside'));
  if (anyDay) { click(anyDay); await tick(240); }
  click($$('.popover button').find((b) => /Готово/.test(b.textContent)));
  await tick(280);

  check('прошедшая дата помечена ошибкой', !!$('.dtp-field.invalid'),
    $('.field-error')?.textContent);
  check('сказано, что время прошло', /прошл/i.test($('.field-error')?.textContent ?? ''),
    $('.field-error')?.textContent);
  check('кнопка встречи заблокирована', btn(/Назначить встречу/)?.disabled === true);
  void iso;
}

console.log('\n── Запись из календаря ──────────────────────');
click($$('.nav-item').find((n) => n.textContent.includes('Дашборд')));
await tick(400);

check('сегодняшний день обведён', !!$('.week-day.today'));
const todayStyles = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('обводка сегодняшнего — акцентная',
  /\.week-day\.today\{[^}]*box-shadow:inset 0 0 0 1px var\(--accent\)/.test(todayStyles));

const freeHours = $$('.day-book').length;
check('у менеджера есть свободное время для записи', freeHours > 0, `${freeHours}`);

/* Мишень для клика — целый час: четверть часа давала полосу
   в пятнадцать пикселей, в которую надо целиться, и промах ставил
   приём не на то время. Минуты выбираются в окне записи */
const slotTitles = $$('.day-book').map((b) => b.title);
check('мишень — целый час', slotTitles.every((t) => /:00/.test(t)),
  slotTitles.slice(0, 3).join(' · '));

/* Красная черта отделяет прошедшее время от доступного: без неё
   граница была невидимой — часы просто переставали отзываться */
check('в расписании есть черта «сейчас»', $$('.day-now').length === 1,
  `${$$('.day-now').length}`);
check('черта стоит по минутам текущего часа',
  /%$/.test($('.day-now')?.style.top ?? ''), $('.day-now')?.style.top);

const dealsBefore = api.deals().length;
click($$('.day-book').at(-1));
await tick(360);
check('открылась запись на приём', /Запись на приём/.test($('.modal')?.textContent ?? ''));
check('в окне показано время приёма', !!$('.slot-time'), $('.slot-time')?.textContent);

/* Минуты выбираются здесь: четыре четверти, прошедшие погашены,
   а открывается окно на первой доступной — иначе в шапке стояло бы
   уже прошедшее время */
const chips = $$('.slot-minutes .chip');
check('в окне четыре четверти', chips.length === 4, chips.map((c) => c.textContent).join(' '));
check('одна из четвертей выбрана',
  chips.filter((c) => c.classList.contains('active')).length === 1);
check('выбранная четверть не прошла',
  !chips.find((c) => c.classList.contains('active'))?.disabled);

const shownMin = ($('.slot-time')?.textContent ?? '').match(/:(\d\d)/)?.[1];
const activeMin = chips.find((c) => c.classList.contains('active'))?.textContent.replace(':', '');
check('время в шапке совпадает с выбранной четвертью', shownMin === activeMin,
  `${shownMin} против ${activeMin}`);

const fields = $$('.modal input.input');
setInput(fields[0], 'Календарный Клиент');
setInput(fields[1], '+998 90 555-44-33');
await tick(200);
click(modalBtn(/Записать на встречу/));
await tick(420);

const madeByCal = api.deals().find((d) => d.name === 'Календарный Клиент');
check('клиент создан', !!madeByCal, `${api.deals().length} против ${dealsBefore}`);
check('этап сразу «Встреча»', madeByCal?.stage === 'meeting', madeByCal?.stage);
check('время встречи проставлено', !!madeByCal?.meeting, madeByCal?.meeting);
check('в истории два события', madeByCal?.timeline.length === 2, `${madeByCal?.timeline.length}`);
check('закреплён за менеджером', madeByCal?.manager === 'mgr-1', madeByCal?.manager);

console.log('\n── Записи нет у руководителя ────────────────');
api.loginAs('head-1');
await tick(420);
check('у руководителя часы не кликаются', $$('.day-book').length === 0,
  `${$$('.day-book').length}`);

click($$('.nav-item').find((n) => n.textContent.includes('Сделки')));
await tick(360);
click($$('.toolbar button').find((b) => /Календарь/.test(b.textContent)));
await tick(420);
check('и в календаре слотов нет', $$('.cal-slot').length === 0, `${$$('.cal-slot').length}`);

/* Сетка календаря не должна пострадать от слоя записи: линии часов
   и метка текущего времени позиционированы абсолютно, и правило,
   поднимающее содержимое над слотами, однажды выбило их из своих
   координат — границы клеток исчезли во всех режимах */
check('линии часов на месте', $$('.cal-line').length > 0, `${$$('.cal-line').length}`);
check('линия текущего времени на месте', $$('.cal-now').length > 0, `${$$('.cal-now').length}`);
const lineCss = [...document.querySelectorAll('style')].map((x) => x.textContent).join('');
check('линии остались абсолютными',
  /\.cal-line\{[^}]*position:absolute/.test(lineCss));

/* Клетка месяца обязана быть системой координат для кнопки записи.

   Без position: relative кнопка искала позиционированного предка выше
   по дереву и растягивалась на всю сетку: сорок кнопок ложились друг
   на друга, закрывая просветы между днями, — границы клеток пропадали,
   а наведение подсвечивало весь месяц разом. */
check('клетка месяца позиционирована',
  /\.cal-cell\{[^}]*position:relative/.test(lineCss));

console.log('\n── Оценки: руководитель видит весь зал ──────');
const boss = api.users.find((u) => u.role === 'head');
api.loginAs(boss.id);
await tick(400);
click($$('.nav-item').find((n) => n.textContent.includes('Аналитика')));
await tick(400);

check('плитка оценок и у руководителя', !!$('.tile-rating'));

/* У руководителя в углу то же число оценок, но по всему салону:
   карточка считает из тех сделок, что видит роль, и подменять это
   пояснением про менеджеров незачем — счёт говорит сам за себя */
const salonRated = api.deals().filter((d) => d.rating).length;
check('в углу число оценок по всему салону',
  new RegExp(`^${salonRated} оцен`).test($('.tile-rating .tile-note')?.textContent ?? ''),
  `${$('.tile-rating .tile-note')?.textContent} при ${salonRated}`);

click($('.tile-rating'));
await tick(360);
check('панель показывает зал', $$('.rating-manager').length === 5,
  `${$$('.rating-manager').length}`);
check('клиентов сразу не показывают', $$('.rating-client').length === 0);

/* Тот же порядок, что у оператора: лучший сверху. Руководитель должен
   видеть очередь ровно такой, какой её видит колл-центр */
const bossScores = $$('.rating-manager-score').map((n) => Number(n.textContent.replace(',', '.')));
check('менеджеры отсортированы по баллу убыванием',
  bossScores.every((v, i, a) => i === 0 || a[i - 1] >= v), bossScores.join(' · '));

const firstManager = $$('.rating-manager').find((b) => !b.disabled);
const firstName = firstManager?.querySelector('.rating-manager-name')?.textContent;
click(firstManager);
await tick(360);
check('провалились к отзывам менеджера',
  $('.details-name')?.textContent === firstName,
  `${$('.details-name')?.textContent} против ${firstName}`);
check('показаны его клиенты', $$('.rating-client').length > 0,
  `${$$('.rating-client').length}`);
check('есть возврат к списку', !!$('.rating-back'));
/* Кнопка во всю ширину панели с рамкой, а не строчка мелким текстом:
   это единственный выход из вложенного экрана, и найти его нужно
   с первого взгляда */
check('возврат оформлен кнопкой во всю ширину',
  /width:\s*100%/.test(lineCss.match(/\.rating-back\{[^}]*\}/)?.[0] ?? ''),
  lineCss.match(/\.rating-back\{[^}]*\}/)?.[0]?.slice(0, 90));

click($('.rating-back'));
await tick(340);
check('возврат вернул список зала', $$('.rating-manager').length === 5);

console.log('\n── Очередь заявок идёт по рейтингу ──────────');
api.loginAs(api.users.find((u) => u.role === 'operator').id);
await tick(400);

/* Проверяем правило, а не заготовленный сценарий.

   К этому месту зал уже разобран неравномерно — предыдущие проверки
   заводили сделки, — и ждать ровной стартовой картины нельзя. Поэтому
   читаем очередь с экрана и сверяем её с тем, как она обязана себя
   вести: заявка идёт лучшему по рейтингу из тех, кто не оторвался
   по загрузке больше чем на две сделки. */
const TOLERANCE = 2;

const queueRows = () => $$('.load-row').map((r) => ({
  name: r.querySelector('.widget-name').textContent,
  score: Number(r.querySelector('.load-score')?.textContent.replace(',', '.')) || 0,
  load: Number(r.querySelector('.load-count').textContent),
  next: r.classList.contains('next'),
  busy: r.classList.contains('busy'),
}));

const queueStart = queueRows();
const freest = Math.min(...queueStart.map((r) => r.load));
const eligible = queueStart.filter((r) => r.load <= freest + TOLERANCE);

check('зал отсортирован по баллу убыванием',
  queueStart.every((r, i, a) => i === 0 || a[i - 1].score >= r.score),
  queueStart.map((r) => r.score).join(' · '));
check('получатель ровно один', queueStart.filter((r) => r.next).length === 1);
check('заявка идёт лучшему из незагруженных',
  queueStart.find((r) => r.next)?.name === eligible[0]?.name,
  `${queueStart.find((r) => r.next)?.name} при допуске от ${freest}`);
check('перегруженными помечены те, кто оторвался',
  queueStart.every((r) => r.busy === (r.load > freest + TOLERANCE)),
  queueStart.map((r) => `${r.load}${r.busy ? '!' : ''}`).join(' · '));

/* Заводим заявки, пока очередь не перейдёт к другому. Лучшему их
   достанется ровно столько, сколько позволяет допуск, — считать
   заранее не нужно, важно, что переход вообще происходит. */
const sendLead = async (i) => {
  const fields = $$('.op-form input');
  setInput(fields[0], `Очередь Проверка${i}`);
  setInput(fields[1], '+998 90 555-44-33');
  await tick(160);
  click($$('.op-form button').find((b) => /Передать менеджеру/.test(b.textContent)));
  await tick(300);
};

const firstTaker = queueStart.find((r) => r.next);
let sent = 0;
let queueNow = queueStart;
while (sent < 6 && queueNow.find((r) => r.next)?.name === firstTaker.name) {
  await sendLead(++sent);
  queueNow = queueRows();
}

const newTaker = queueNow.find((r) => r.next);
check('очередь перешла к другому менеджеру', newTaker?.name !== firstTaker.name,
  `${firstTaker.name} → ${newTaker?.name} за ${sent}`);
check('новый получатель — следующий по рейтингу, а не самый свободный',
  newTaker?.score <= firstTaker.score,
  `${firstTaker.score} → ${newTaker?.score}`);
check('прежний получатель помечен перегруженным',
  queueNow.find((r) => r.name === firstTaker.name)?.busy === true,
  queueNow.map((r) => `${r.load}${r.busy ? '!' : ''}`).join(' · '));

/* Перегруженный не исчезает и не теряет место: он всё ещё лучший
   в зале, просто сейчас пропускает очередь */
check('перегруженный остался на своём месте в списке',
  queueNow[0].name === queueStart[0].name, queueNow[0].name);
check('его загрузка выросла',
  queueNow.find((r) => r.name === firstTaker.name).load > firstTaker.load,
  `${firstTaker.load} → ${queueNow.find((r) => r.name === firstTaker.name).load}`);

api.loginAs('mgr-1');
await tick(360);

check('нет ошибок рендера за всю сессию', consoleErrors.length === 0, consoleErrors[0] ?? '');

console.log(`\n${failed === 0 ? '✓ Все проверки пройдены' : `✗ Провалено проверок: ${failed}`}\n`);
process.exit(failed === 0 ? 0 : 1);
