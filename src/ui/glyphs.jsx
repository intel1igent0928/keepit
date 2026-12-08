/**
 * Единый набор иконок вместо эмодзи: тонкая линия 1.8, скругления, один стиль везде.
 * В данных (категории, цели, события) могут лежать старые эмодзи — они автоматически
 * показываются соответствующей иконкой (EMOJI → имя), переносить данные не нужно.
 * У каждой иконки свой мягкий цвет подложки (TONE) — список читается быстрее.
 */

const P = {
  food: (
    <>
      <path d="M7 3v7a2 2 0 0 0 2 2v9" />
      <path d="M5 3v5a2 2 0 0 0 2 2M11 3v5a2 2 0 0 1-2 2" />
      <path d="M17 21V3c-2 1.5-3 4-3 7 0 2 1 3 3 3" />
    </>
  ),
  lunch: (
    <>
      <path d="M4 11h16a8 8 0 0 1-16 0Z" />
      <path d="M9 7c0-1 1-1.5 1-2.5M13 7c0-1 1-1.5 1-2.5M8 21h8" />
    </>
  ),
  transport: (
    <>
      <path d="M5 17v-6l2.2-4.6A2 2 0 0 1 9 5.3h6a2 2 0 0 1 1.8 1.1L19 11v6" />
      <path d="M4 11h16M5 17h14M6 17v2M18 17v2" />
      <circle cx="8" cy="14" r=".6" fill="currentColor" />
      <circle cx="16" cy="14" r=".6" fill="currentColor" />
    </>
  ),
  groceries: (
    <>
      <path d="M3 4h2.2l2.3 10.5h10.2L20 7.5H6.3" />
      <circle cx="9" cy="19" r="1.5" />
      <circle cx="17" cy="19" r="1.5" />
    </>
  ),
  home: <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />,
  phone: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2.5" />
      <path d="M11 18h2" />
    </>
  ),
  internet: (
    <>
      <path d="M4 9.5a12 12 0 0 1 16 0M7 13a7.5 7.5 0 0 1 10 0M10 16.4a3 3 0 0 1 4 0" />
      <circle cx="12" cy="19.3" r=".7" fill="currentColor" />
    </>
  ),
  subscriptions: (
    <>
      <path d="M9 18V6l10-2v12" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="16" r="2" />
    </>
  ),
  health: (
    <>
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />
      <path d="M8.5 11.5h2l1-2 2 4 1-2h1" />
    </>
  ),
  education: (
    <>
      <path d="m3 9 9-4 9 4-9 4-9-4Z" />
      <path d="M7 11v4c0 1.5 2.5 3 5 3s5-1.5 5-3v-4M21 9v5" />
    </>
  ),
  fun: (
    <>
      <path d="M7.5 8h9a4 4 0 0 1 4 4v1.2a2.8 2.8 0 0 1-5 1.7L14 13h-4l-1.5 1.9a2.8 2.8 0 0 1-5-1.7V12a4 4 0 0 1 4-4Z" />
      <path d="M8 10.5v3M6.5 12h3" />
      <circle cx="15.5" cy="11.2" r=".6" fill="currentColor" />
      <circle cx="17.3" cy="12.8" r=".6" fill="currentColor" />
    </>
  ),
  clothes: <path d="m8 4 4 2 4-2 4 3-2.5 3.5L16 10v10H8V10l-1.5.5L4 7l4-3Z" />,
  gifts: (
    <>
      <rect x="4" y="9" width="16" height="11" rx="1.8" />
      <path d="M3 9h18M12 9v11" />
      <path d="M12 9c-1.4-2.8-5-3.3-5-1.2C7 9 9.5 9 12 9Zm0 0c1.4-2.8 5-3.3 5-1.2C17 9 14.5 9 12 9Z" />
    </>
  ),
  travel: (
    <>
      <rect x="4" y="7" width="16" height="12.5" rx="2.5" />
      <path d="M9 7V5.2A1.2 1.2 0 0 1 10.2 4h3.6A1.2 1.2 0 0 1 15 5.2V7M4 12.5h16M9 12.5v2M15 12.5v2" />
    </>
  ),
  box: (
    <>
      <path d="m4 8 8-4 8 4v8l-8 4-8-4V8Z" />
      <path d="m4 8 8 4 8-4M12 12v8" />
    </>
  ),
  salary: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2.5" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M6.5 9.5h.01M17.5 14.5h.01" strokeWidth="2.4" />
    </>
  ),
  coins: (
    <>
      <ellipse cx="12" cy="7" rx="6" ry="2.5" />
      <path d="M6 7v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V7M6 11v4.5C6 16.9 8.7 18 12 18s6-1.1 6-2.5V11" />
    </>
  ),
  sparkle: (
    <>
      <path d="M12 3.5c.6 3.8 2.7 5.9 6.5 6.5-3.8.6-5.9 2.7-6.5 6.5-.6-3.8-2.7-5.9-6.5-6.5 3.8-.6 5.9-2.7 6.5-6.5Z" />
      <path d="M18.5 16v4M16.5 18h4" />
    </>
  ),
  swap: <path d="M4 8h13l-3-3M20 16H7l3 3" />,
  flag: <path d="M5 21V4M5 4h11.5l-2.2 4 2.2 4H5" />,
  wallet: (
    <>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H17v3.5" />
      <path d="M4 7.5V17a2.5 2.5 0 0 0 2.5 2.5H20v-11H6.5A2.5 2.5 0 0 1 4 7.5Z" />
      <path d="M16 14h.01" strokeWidth="2.6" />
    </>
  ),
  piggy: (
    <>
      <path d="M5 11.5a7 6 0 0 1 13.2-2.6L20.5 8v4l-1.6.7A7 6 0 0 1 16 16.6V19h-2.5v-1.6a8 8 0 0 1-3 0V19H8v-2.4a6 6 0 0 1-3-5.1Z" />
      <path d="M10 6.2 11 3.5h2l1 2.7" />
      <circle cx="15.5" cy="10.5" r=".6" fill="currentColor" />
    </>
  ),
  arrowIn: <path d="M12 4v10M8 10l4 4 4-4M4 15.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5" />,
  arrowOut: <path d="M12 14V4M8 8l4-4 4 4M4 15.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5" />,
  repeat: <path d="M4 12a8 8 0 0 1 13.7-5.7L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.7L4 15.5M4 20v-4.5h4.5" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  cake: (
    <>
      <path d="M4 20h16M5 20v-6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6" />
      <path d="M5 15.5c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 5 0M12 12V8.5" />
      <path d="M12 4.5c.8 1 .8 2 0 2.5-.8-.5-.8-1.5 0-2.5Z" />
    </>
  ),
  tree: <path d="m12 3 5 7h-3l4 6H6l4-6H7l5-7ZM12 16v4" />,
  ring: (
    <>
      <circle cx="12" cy="15" r="5" />
      <path d="m9.5 6.5 2.5 3 2.5-3L13 4h-2Z" />
    </>
  ),
  keypad: <path d="M6 5.5h.01M12 5.5h.01M18 5.5h.01M6 12h.01M12 12h.01M18 12h.01M6 18.5h.01M12 18.5h.01M18 18.5h.01" strokeWidth="3.2" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5Z" />
    </>
  ),
  bell: <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15ZM10 20.5a2.2 2.2 0 0 0 4 0M12 5V3.5" />,
  mosque: <path d="M6 20v-6a6 6 0 0 1 12 0v6M4 20h16M12 5.5V3M10 20v-3a2 2 0 0 1 4 0v3" />,
  target: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </>
  ),
  laptop: (
    <>
      <rect x="5" y="5" width="14" height="10" rx="1.5" />
      <path d="M3 18.5h18" />
    </>
  ),
  car: (
    <>
      <path d="M5 16v-4l1.8-4.2A2 2 0 0 1 8.6 6.5h6.8a2 2 0 0 1 1.8 1.3L19 12v4" />
      <path d="M4 12h16M5 16h14" />
      <circle cx="8" cy="16.5" r="1.6" />
      <circle cx="16" cy="16.5" r="1.6" />
    </>
  ),
  shield: <path d="m12 3 7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3Z" />,
  receipt: (
    <>
      <path d="M6 3h12v18l-2.5-1.5L13 21l-2-1.5L9 21l-1.5-1.5L6 21V3Z" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20V4M4 20h16" />
      <path d="M8 16v-4M12 16V8M16 16v-6" strokeWidth="2.2" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  skip: <path d="m6 6 7 6-7 6V6ZM17 6v12" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  edit: <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4" />,
  trash: (
    <>
      <path d="M4 7h16M10 11v6M14 11v6" />
      <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5h6V7" />
    </>
  ),
  bolt: <path d="M13 3 5 13.5h6L10.5 21 19 10.5h-6L13 3Z" />,
  bulb: (
    <>
      <path d="M9 17h6M10 20.5h4" />
      <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V17h5.2v-1.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z" />
    </>
  ),
  alert: (
    <>
      <path d="M12 4 2.8 19.5h18.4L12 4Z" />
      <path d="M12 10v4.5M12 17h.01" strokeWidth="2.2" />
    </>
  ),
  trendUp: <path d="M4 17 10 11l3.5 3.5L20 8M15 8h5v5" />,
  trendDown: <path d="m4 7 6 6 3.5-3.5L20 16M15 16h5v-5" />,
  download: <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14" />,
  folder: <path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V7.5Z" />,
  refresh: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />,
  send: <path d="M4 12 20 4l-5 16-3.5-6.5L4 12ZM11.5 13.5 20 4" />,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
  sliders: (
    <>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </>
  ),
  dice: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <circle cx="9" cy="9" r=".8" fill="currentColor" />
      <circle cx="15" cy="15" r=".8" fill="currentColor" />
      <circle cx="12" cy="12" r=".8" fill="currentColor" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
    </>
  ),
  moon: <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z" />,
  auto: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5Z" fill="currentColor" stroke="none" />
    </>
  ),
  feather: <path d="M20 4c-7 0-13 5-13 12v4M7 16c4 0 9-2 11-7M4 20l4-4" />,
  hand: <path d="M7 11V6.5a1.5 1.5 0 0 1 3 0V10m0-.5V5a1.5 1.5 0 0 1 3 0v5m0-1a1.5 1.5 0 0 1 3 0v2m0-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.8-2.4L4 14.5a1.6 1.6 0 0 1 2.4-2l.6.6" />,
  cash: (
    <>
      <rect x="3" y="7" width="18" height="11" rx="2" />
      <path d="M3 11h18" />
      <path d="M7 15h3" />
    </>
  ),
  flame: <path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.9-7.9.4 1.6 1.2 2.7 2.3 3.3C11.5 7.4 12.6 4.6 15 3c-.3 2.5.4 4.4 1.8 6.2 1.1 1.4 1.7 2.9 1.7 5.6 0 3.6-2.6 6.2-6.5 6.2Z" />,
  dots: (
    <>
      <circle cx="6" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
};

/** Старые эмодзи из данных → имя иконки. */
const EMOJI = {
  '🍔': 'food', '🍽️': 'lunch', '🍽': 'lunch', '🚕': 'transport', '🚇': 'transport', '🛒': 'groceries', '🏠': 'home',
  '📱': 'phone', '🌐': 'internet', '🎵': 'subscriptions', '💊': 'health', '📚': 'education', '🎓': 'education',
  '🎮': 'fun', '👔': 'clothes', '🎁': 'gifts', '✈️': 'travel', '📦': 'box', '💰': 'salary', '💵': 'coins',
  '➕': 'sparkle', '🤝': 'swap', '🏁': 'flag', '👛': 'wallet', '🏦': 'piggy', '📌': 'calendar', '⚡': 'bolt',
  '🎯': 'target', '💻': 'laptop', '🚗': 'car', '💍': 'ring', '🛟': 'shield', '🎉': 'sparkle', '🎂': 'cake',
  '💐': 'gifts', '🎄': 'tree', '🕌': 'mosque', '📅': 'calendar', '↔️': 'swap',
};

/** Категория → иконка (если в данных у категории эмодзи — всё равно берём иконку по id). */
const CATEGORY = {
  food: 'food', lunch: 'lunch', transport: 'transport', groceries: 'groceries', home: 'home', phone: 'phone',
  internet: 'internet', subscriptions: 'subscriptions', health: 'health', education: 'education', fun: 'fun',
  clothes: 'clothes', gifts: 'gifts', travel: 'travel', other: 'box', salary: 'salary', allowance: 'coins',
  extra: 'sparkle', debt: 'swap', opening: 'flag',
};

/** Мягкий цвет подложки для каждой иконки. */
const TONE = {
  food: 'peach', lunch: 'apricot', transport: 'sky', groceries: 'mint', home: 'sand', phone: 'lilac', internet: 'sky',
  subscriptions: 'lilac', health: 'rose', education: 'sky', fun: 'lilac', clothes: 'rose', gifts: 'rose', travel: 'sky',
  box: 'sand', salary: 'apricot', coins: 'apricot', sparkle: 'peach', swap: 'sand', flag: 'sand', wallet: 'peach',
  piggy: 'sky', calendar: 'sand', bolt: 'apricot', target: 'peach', laptop: 'sky', car: 'sky', ring: 'rose', shield: 'mint',
  cake: 'rose', tree: 'mint', mosque: 'sky', receipt: 'sand', search: 'sand', chart: 'lilac', arrowIn: 'mint',
  arrowOut: 'rose', repeat: 'sand', cash: 'apricot', refresh: 'rose', download: 'sky', folder: 'apricot',
};

export const resolveIcon = (icon) => (P[icon] ? icon : EMOJI[icon] || 'box');
export const categoryIcon = (category) => CATEGORY[category?.id] || resolveIcon(category?.icon);
export const toneOf = (name) => TONE[name] || 'sand';

/** Иконка в строке текста (наследует цвет). */
export function Glyph({ name, className = '', strokeWidth = 1.8 }) {
  const id = resolveIcon(name);
  return (
    <svg className={`glyph ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {P[id]}
    </svg>
  );
}

/** Иконка на мягкой цветной подложке — для строк списков, категорий, целей. */
export function IconTile({ icon, tone, className = '' }) {
  const id = resolveIcon(icon);
  return (
    <span className={`ic ic-${tone || toneOf(id)} ${className}`} aria-hidden="true">
      <Glyph name={id} />
    </span>
  );
}

/** Варианты иконок для выбора (цели, события). */
export const GOAL_ICONS = ['target', 'laptop', 'phone', 'car', 'home', 'travel', 'education', 'ring', 'gifts', 'shield'];
export const EVENT_ICONS = ['sparkle', 'cake', 'gifts', 'tree', 'ring', 'mosque', 'travel', 'calendar'];
