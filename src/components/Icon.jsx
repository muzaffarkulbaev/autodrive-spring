/* Иконки — собственные SVG, без библиотек.
   Единый вид: 16×16, обводка currentColor, толщина 1.4. */

const base = {
  width: 16,
  height: 16,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.4,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

export const IconDashboard = (p) => (
  <svg {...base} {...p}>
    <rect x="2" y="2" width="5" height="5" rx="1.2" />
    <rect x="9" y="2" width="5" height="8" rx="1.2" />
    <rect x="2" y="9" width="5" height="5" rx="1.2" />
    <rect x="9" y="12" width="5" height="2" rx="1" />
  </svg>
);

export const IconDeals = (p) => (
  <svg {...base} {...p}>
    <rect x="2" y="2.5" width="3.6" height="11" rx="1.2" />
    <rect x="6.9" y="2.5" width="3.6" height="7.5" rx="1.2" />
    <rect x="11.8" y="2.5" width="2.2" height="9.5" rx="1.1" />
  </svg>
);

export const IconCar = (p) => (
  <svg {...base} {...p}>
    <path d="M2.2 10.4V8.2l1.5-3.3a1.4 1.4 0 0 1 1.3-.8h5.8a1.4 1.4 0 0 1 1.3.8l1.5 3.3v2.2" />
    <path d="M2.2 8.4h11.6" />
    <circle cx="4.9" cy="10.6" r="1.3" />
    <circle cx="11.1" cy="10.6" r="1.3" />
  </svg>
);

export const IconArchive = (p) => (
  <svg {...base} {...p}>
    <rect x="2" y="2.8" width="12" height="3" rx="1" />
    <path d="M3.1 5.8v6.1a1.3 1.3 0 0 0 1.3 1.3h7.2a1.3 1.3 0 0 0 1.3-1.3V5.8" />
    <path d="M6.6 8.6h2.8" />
  </svg>
);

export const IconBell = (p) => (
  <svg {...base} {...p}>
    <path d="M4.2 6.8a3.8 3.8 0 1 1 7.6 0c0 2.4.8 3.5 1.2 3.9H3c.4-.4 1.2-1.5 1.2-3.9Z" />
    <path d="M6.6 12.7a1.6 1.6 0 0 0 2.8 0" />
  </svg>
);

export const IconSearch = (p) => (
  <svg {...base} {...p}>
    <circle cx="7.2" cy="7.2" r="4.2" />
    <path d="m10.4 10.4 2.6 2.6" />
  </svg>
);

/* Тоггл панели: рамка с вертикальной перегородкой.
   side='left' — перегородка слева (сайдбар), 'right' — справа. */
export const IconPanelToggle = ({ side = 'left', ...p }) => (
  <svg {...base} {...p}>
    <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" />
    <path d={side === 'left' ? 'M6.4 3.1v9.8' : 'M9.6 3.1v9.8'} />
  </svg>
);

export const IconPhone = (p) => (
  <svg {...base} {...p}>
    <path d="M5.6 2.6H3.4a1.2 1.2 0 0 0-1.2 1.3c.3 5.3 4.6 9.6 9.9 9.9a1.2 1.2 0 0 0 1.3-1.2v-2.2a1.2 1.2 0 0 0-1-1.2l-1.7-.3a1.2 1.2 0 0 0-1.2.5l-.5.7a9.3 9.3 0 0 1-3.5-3.5l.7-.5a1.2 1.2 0 0 0 .5-1.2l-.3-1.7a1.2 1.2 0 0 0-1.2-1Z" />
  </svg>
);

export const IconUsers = (p) => (
  <svg {...base} {...p}>
    <circle cx="6.2" cy="5.6" r="2.4" />
    <path d="M2.2 13.2a4 4 0 0 1 8 0" />
    <path d="M10.6 3.5a2.4 2.4 0 0 1 0 4.3" />
    <path d="M11.6 9.7a4 4 0 0 1 2.2 3.5" />
  </svg>
);

export const IconSettings = (p) => (
  <svg {...base} {...p}>
    <circle cx="8" cy="8" r="2.1" />
    <path d="M12.8 9.8a1 1 0 0 0 .2 1.1l.1.1a1.2 1.2 0 1 1-1.7 1.7l-.1-.1a1 1 0 0 0-1.1-.2 1 1 0 0 0-.6.9v.2a1.2 1.2 0 1 1-2.4 0v-.1a1 1 0 0 0-.7-.9 1 1 0 0 0-1.1.2l-.1.1a1.2 1.2 0 1 1-1.7-1.7l.1-.1a1 1 0 0 0 .2-1.1 1 1 0 0 0-.9-.6h-.2a1.2 1.2 0 1 1 0-2.4h.1a1 1 0 0 0 .9-.7 1 1 0 0 0-.2-1.1l-.1-.1a1.2 1.2 0 1 1 1.7-1.7l.1.1a1 1 0 0 0 1.1.2h.1a1 1 0 0 0 .6-.9v-.2a1.2 1.2 0 1 1 2.4 0v.1a1 1 0 0 0 .6.9 1 1 0 0 0 1.1-.2l.1-.1a1.2 1.2 0 1 1 1.7 1.7l-.1.1a1 1 0 0 0-.2 1.1v.1a1 1 0 0 0 .9.6h.2a1.2 1.2 0 1 1 0 2.4h-.1a1 1 0 0 0-.9.6Z" />
  </svg>
);

export const IconLogout = (p) => (
  <svg {...base} {...p}>
    <path d="M6.2 13.4H3.9a1.3 1.3 0 0 1-1.3-1.3V3.9a1.3 1.3 0 0 1 1.3-1.3h2.3" />
    <path d="m10.3 11.1 3.1-3.1-3.1-3.1" />
    <path d="M13.4 8H6.2" />
  </svg>
);

export const IconRefresh = (p) => (
  <svg {...base} {...p}>
    <path d="M13.4 6.9a5.5 5.5 0 0 0-9.4-2.6L2.6 5.6" />
    <path d="M2.6 9.1a5.5 5.5 0 0 0 9.4 2.6l1.4-1.3" />
    <path d="M2.6 2.9v2.7h2.7M13.4 13.1v-2.7h-2.7" />
  </svg>
);

export const IconCheck = (p) => (
  <svg {...base} {...p}>
    <path d="m3.4 8.4 3 3 6.2-6.8" />
  </svg>
);

export const IconFilter = (p) => (
  <svg {...base} {...p}>
    <path d="M2.4 3.6h11.2l-4.3 5v4.1l-2.6 1.3V8.6L2.4 3.6Z" />
  </svg>
);

export const IconSort = (p) => (
  <svg {...base} {...p}>
    <path d="M4.6 2.9v10.2M2.4 10.9l2.2 2.2 2.2-2.2" />
    <path d="M11.4 13.1V2.9M9.2 5.1l2.2-2.2 2.2 2.2" />
  </svg>
);

export const IconPlus = (p) => (
  <svg {...base} {...p}>
    <path d="M8 3.2v9.6M3.2 8h9.6" />
  </svg>
);

export const IconList = (p) => (
  <svg {...base} {...p}>
    <path d="M5.6 4.2h8.2M5.6 8h8.2M5.6 11.8h8.2" />
    <path d="M2.5 4.2h.01M2.5 8h.01M2.5 11.8h.01" />
  </svg>
);

export const IconCalendar = (p) => (
  <svg {...base} {...p}>
    <rect x="2.2" y="3.4" width="11.6" height="10.4" rx="1.6" />
    <path d="M2.2 6.6h11.6M5.6 2.2v2.4M10.4 2.2v2.4" />
  </svg>
);

export const IconSun = (p) => (
  <svg {...base} {...p}>
    <circle cx="8" cy="8" r="3.1" />
    <path d="M8 1.6v1.4M8 13v1.4M3.5 3.5l1 1M11.5 11.5l1 1M1.6 8h1.4M13 8h1.4M3.5 12.5l1-1M11.5 4.5l1-1" />
  </svg>
);

export const IconMoon = (p) => (
  <svg {...base} {...p}>
    <path d="M13.2 9.4A5.6 5.6 0 0 1 6.6 2.8a5.6 5.6 0 1 0 6.6 6.6Z" />
  </svg>
);

export const IconChart = (p) => (
  <svg {...base} {...p}>
    <path d="M2.2 13.4h11.6" />
    <rect x="3" y="8.4" width="2.6" height="4" rx="0.8" />
    <rect x="6.9" y="5.2" width="2.6" height="7.2" rx="0.8" />
    <rect x="10.8" y="2.6" width="2.6" height="9.8" rx="0.8" />
  </svg>
);

/* Звезда — единственная иконка, у которой есть заливка.

   Остальные в проекте нарисованы обводкой, и звезду можно было бы
   оставить контурной, но тогда пустая и заполненная отличались бы
   только цветом линии: с двух шагов «три из пяти» превращалось
   в пять одинаковых звёзд. Заливка эту разницу держит. */
export const IconStar = ({ filled = false, ...p }) => (
  <svg
    {...base}
    fill={filled ? 'currentColor' : 'none'}
    strokeWidth={filled ? 1 : 1.4}
    {...p}
  >
    <path d="M8 1.9l1.86 3.77 4.16.6-3.01 2.94.71 4.14L8 11.4l-3.72 1.95.71-4.14L1.98 6.27l4.16-.6z" />
  </svg>
);
