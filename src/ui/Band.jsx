/**
 * «Витрина» вверху экрана: песочный фон, по нему медленно переливаются мягкие
 * светлые пятна, а поверх плавают монетки с замочной скважиной — знак KeepIt («сохрани»).
 * У каждого экрана свои оттенки пятен и своя раскладка монеток.
 * Всё на CSS-трансформациях — телефон не греется; при «Уменьшить движение» всё стоит на месте.
 */

/** Монетка KeepIt: ободок и замочная скважина тонкой линией. */
function Coin({ className }) {
  return (
    <svg className={`kp-coin ${className}`} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <circle cx="50" cy="50" r="46" />
      <circle cx="50" cy="50" r="37" />
      <path d="M50 30.5a8 8 0 0 0-4.7 14.5L42.4 59.5h15.2L54.7 45A8 8 0 0 0 50 30.5Z" />
    </svg>
  );
}

function Blobs() {
  return (
    <div className="band-blobs">
      <span className="b1" />
      <span className="b2" />
      <span className="b3" />
    </div>
  );
}

const COINS = ['c1', 'c2', 'c3', 'c4'];

export function Band({ children, className = '', full = false, variant = 'home' }) {
  return (
    <section className={`band band-${variant}${full ? ' band-full' : ''} ${className}`}>
      <div className="band-bg" aria-hidden="true">
        <Blobs />
        {COINS.map((c) => <Coin key={c} className={c} />)}
        {full && <Coin className="c5" />}
      </div>
      <div className="band-content">{children}</div>
    </section>
  );
}

/** Фон главной за карточками: те же пятна и монетки, но бледные — чтобы экран не был пустым. */
export function PageDecor() {
  return (
    <div className="page-decor" aria-hidden="true">
      <span className="pd-blob p1" />
      <span className="pd-blob p2" />
      <Coin className="d1" />
      <Coin className="d2" />
      <Coin className="d3" />
    </div>
  );
}

/** Знак KeepIt: замочная скважина в монете — «сохрани». */
export function LogoMark({ size = 72 }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 72 72" aria-hidden="true">
      <rect x="0" y="0" width="72" height="72" rx="20" fill="#fffdf9" />
      <circle cx="36" cy="36" r="21" fill="none" stroke="#6b4a2d" strokeOpacity="0.3" strokeWidth="1.4" />
      <circle cx="36" cy="36" r="17.5" fill="none" stroke="#6b4a2d" strokeWidth="2.2" />
      <path d="M36 25.5a5.5 5.5 0 0 0-3.2 10l-2 10h10.4l-2-10A5.5 5.5 0 0 0 36 25.5Z" fill="#6b4a2d" />
    </svg>
  );
}
