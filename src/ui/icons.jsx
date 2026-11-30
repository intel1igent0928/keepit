/** Иконки интерфейса (меню, навигация). Обводка 1.8, скругления — в одном стиле. */
const Svg = ({ children, ...props }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    {children}
  </svg>
);

export const IconHome = () => (
  <Svg>
    <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />
  </Svg>
);

export const IconList = () => (
  <Svg>
    <rect x="4" y="3.5" width="16" height="17" rx="3" />
    <path d="M8 8.5h8M8 12h8M8 15.5h5" />
  </Svg>
);

export const IconPlus = () => (
  <Svg strokeWidth="2.4">
    <path d="M12 5v14M5 12h14" />
  </Svg>
);

/** Копилка — «сейф-кувшин» с монетой. */
export const IconSavings = () => (
  <Svg>
    <path d="M5 11.5a7 6 0 0 1 13.2-2.6L20.5 8v4l-1.6.7A7 6 0 0 1 16 16.6V19h-2.5v-1.6a8 8 0 0 1-3 0V19H8v-2.4a6 6 0 0 1-3-5.1Z" />
    <path d="M10 6.2 11 3.5h2l1 2.7" />
    <circle cx="15.5" cy="10.5" r=".6" fill="currentColor" />
  </Svg>
);

export const IconMore = () => (
  <Svg>
    <rect x="4" y="4" width="6.5" height="6.5" rx="2" />
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="2" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="2" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2" />
  </Svg>
);

export const IconBack = () => (
  <Svg strokeWidth="2.2">
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </Svg>
);

export const IconCalendar = () => (
  <Svg>
    <rect x="3.5" y="5" width="17" height="15" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
    <path d="M8 14h2M14 14h2M8 17h2" />
  </Svg>
);

/** Долги: встречные стрелки «дал — вернули». */
export const IconSwap = () => (
  <Svg>
    <path d="M4 8h13l-3-3M20 16H7l3 3" />
  </Svg>
);

export const IconChart = () => (
  <Svg>
    <path d="M4 20V4M4 20h16" />
    <path d="M8 16v-4M12 16V8M16 16v-6" strokeWidth="2.2" />
  </Svg>
);

export const IconSliders = () => (
  <Svg>
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </Svg>
);

export const IconInfo = () => (
  <Svg>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5M12 8h.01" strokeWidth="2.2" />
  </Svg>
);
