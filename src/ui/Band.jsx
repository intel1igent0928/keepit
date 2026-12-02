/**
 * «Витрина» вверху экрана: ровный спокойный фон и тонкий линейный узор, как гравировка на купюре.
 *   home    — розетка-гильош (переплетённые волнистые кольца);
 *   ops     — гравированные волны;
 *   savings — кольца монеты с насечкой по краю;
 *   more    — сетка точек.
 * Узоры неподвижны и посчитаны один раз при загрузке модуля.
 */

const f = (n) => n.toFixed(1);

/** Замкнутая волнистая окружность: r(θ) = R + A·sin(kθ + φ). */
function wavyRing(R, A, k, phase, steps = 240) {
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 * Math.PI;
    const r = R + A * Math.sin(k * t + phase);
    d += `${i ? 'L' : 'M'}${f(r * Math.cos(t))} ${f(r * Math.sin(t))}`;
  }
  return `${d}Z`;
}

/** Розетка-гильош: много колец со сдвигом фазы — линии переплетаются, как на банкноте. */
function rosette({ rings, r0, step, amp, petals }) {
  return Array.from({ length: rings }, (_, i) => wavyRing(r0 + i * step, amp, petals, (i * Math.PI) / (rings / 2)));
}

const ROSETTE = rosette({ rings: 16, r0: 70, step: 7, amp: 16, petals: 12 });
const ROSETTE_SMALL = rosette({ rings: 10, r0: 40, step: 6, amp: 10, petals: 9 });

function Rosette({ className = '', paths = ROSETTE }) {
  return (
    <svg className={`band-pattern rosette ${className}`} viewBox="-200 -200 400 400" aria-hidden="true" focusable="false">
      {paths.map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}

const WAVES = Array.from({ length: 11 }, (_, i) => {
  const y = 30 + i * 24;
  const amp = 10 + i * 1.2;
  let d = `M0 ${y}`;
  for (let x = 0; x <= 800; x += 10) d += `L${x} ${f(y + amp * Math.sin((x / 400) * 2 * Math.PI + i * 0.45))}`;
  return d;
});

function Waves() {
  return (
    <svg className="band-pattern waves" viewBox="0 0 800 300" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {WAVES.map((d, i) => <path key={i} d={d} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}

const TICKS = Array.from({ length: 72 }, (_, i) => {
  const a = (i / 72) * 2 * Math.PI;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return `M${f(176 * c)} ${f(176 * s)}L${f(190 * c)} ${f(190 * s)}`;
}).join('');

function Coin() {
  return (
    <svg className="band-pattern coin" viewBox="-200 -200 400 400" aria-hidden="true" focusable="false">
      {Array.from({ length: 7 }, (_, i) => <circle key={i} r={40 + i * 20} />)}
      <circle r="168" />
      <path d={TICKS} />
    </svg>
  );
}

function Dots() {
  return (
    <svg className="band-pattern dots" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="band-dots" width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.1" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#band-dots)" />
    </svg>
  );
}

const PATTERNS = { home: Rosette, ops: Waves, savings: Coin, more: Dots };

/** Фон страницы за карточками: та же гравировка, но совсем бледная — чтобы экран не был пустым. */
export function PageDecor() {
  return (
    <div className="page-decor" aria-hidden="true">
      <Rosette className="d1" />
      <Waves />
      <Rosette className="d2" paths={ROSETTE_SMALL} />
    </div>
  );
}

export function Band({ children, className = '', full = false, variant = 'home' }) {
  const Pattern = PATTERNS[variant] || Rosette;
  return (
    <section className={`band band-${variant}${full ? ' band-full' : ''} ${className}`}>
      <div className="band-bg" aria-hidden="true">
        <Pattern />
        {full && <Rosette className="second" paths={ROSETTE_SMALL} />}
      </div>
      <div className="band-content">{children}</div>
    </section>
  );
}

/** Знак KeepIt: замочная скважина в монете — «сохрани». */
export function LogoMark({ size = 72 }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 72 72" aria-hidden="true">
      <rect x="0" y="0" width="72" height="72" rx="16" fill="#c65d3c" />
      <circle cx="36" cy="36" r="21" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.2" />
      <circle cx="36" cy="36" r="17.5" fill="none" stroke="#fff" strokeWidth="2" />
      <path d="M36 25.5a5.5 5.5 0 0 0-3.2 10l-2 10h10.4l-2-10A5.5 5.5 0 0 0 36 25.5Z" fill="#fff" />
    </svg>
  );
}
