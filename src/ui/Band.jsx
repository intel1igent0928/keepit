/**
 * «Витрина» вверху экрана. У каждого экрана своя — свой оттенок и свой живой узор:
 *   home    — «рассвет»: персик, живое «сияние» — цветные пятна перетекают, как жидкость;
 *   ops     — «сумерки»: лаванда → персик, плавные волны (текут);
 *   savings — «небо»: голубой → сирень, круги как от капли (дышат);
 *   more    — «сливки»: масляно-кремовый, мерцающие точки.
 * Плюс мягкие пятна света, которые плавно плывут. Всё — CSS-трансформации, телефон не греется;
 * при «Уменьшить движение» узоры стоят на месте.
 */

/** «Сияние»: мягкие цветные пятна медленно перетекают и меняют форму — как жидкость. */
function Aurora() {
  return (
    <div className="band-pattern aurora" aria-hidden="true">
      <span className="a1" />
      <span className="a2" />
      <span className="a3" />
      <span className="a4" />
    </div>
  );
}

/** Волны: ширина в два экрана, сдвигается по кругу — бесшовно «течёт». */
function Waves() {
  const wave = (y, amp, phase) => {
    let d = `M0 ${y}`;
    for (let x = 0; x <= 800; x += 20) d += ` L${x} ${(y + amp * Math.sin((x / 400) * 2 * Math.PI + phase)).toFixed(1)}`;
    return d;
  };
  return (
    <svg className="band-pattern waves" viewBox="0 0 800 300" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {Array.from({ length: 9 }, (_, i) => (
        <path key={i} d={wave(40 + i * 28, 14 + i * 1.5, i * 0.5)} />
      ))}
    </svg>
  );
}

function Ripples() {
  return (
    <svg className="band-pattern ripples" viewBox="-200 -200 400 400" aria-hidden="true" focusable="false">
      {Array.from({ length: 9 }, (_, i) => (
        <circle key={i} cx="0" cy="0" r={22 + i * 22} style={{ animationDelay: `${-i * 0.6}s` }} />
      ))}
    </svg>
  );
}

function Dots() {
  return (
    <svg className="band-pattern dots" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="band-dots" width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.6" />
        </pattern>
      </defs>
      <rect width="200%" height="200%" fill="url(#band-dots)" />
    </svg>
  );
}

const PATTERNS = { home: Aurora, ops: Waves, savings: Ripples, more: Dots };

export function Band({ children, className = '', full = false, variant = 'home' }) {
  const Pattern = PATTERNS[variant] || Aurora;
  return (
    <section className={`band band-${variant}${full ? ' band-full' : ''} ${className}`}>
      <div className="band-bg" aria-hidden="true">
        <span className="band-glow g1" />
        <span className="band-glow g2" />
        <Pattern />
      </div>
      <div className="band-content">{children}</div>
    </section>
  );
}

/** Знак KeepIt: замочная скважина в монете — «сохрани». Персиковый градиент. */
export function LogoMark({ size = 72 }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 72 72" aria-hidden="true">
      <defs>
        <linearGradient id="lm-peach" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffc6a8" />
          <stop offset="1" stopColor="#f07f5c" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="72" height="72" rx="22" fill="url(#lm-peach)" />
      <rect x="0.75" y="0.75" width="70.5" height="70.5" rx="21.5" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="1.5" />
      <circle cx="36" cy="36" r="20" fill="rgba(255,255,255,0.22)" stroke="#fff" strokeWidth="2" />
      <path d="M36 25.5a5.5 5.5 0 0 0-3.2 10l-2 10h10.4l-2-10A5.5 5.5 0 0 0 36 25.5Z" fill="#fff" />
    </svg>
  );
}
