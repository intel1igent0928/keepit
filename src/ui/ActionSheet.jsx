import { Sheet } from './Sheet.jsx';
import { useGuard } from './hooks.js';

/** Меню действий снизу: работает одинаково в Telegram и в браузере. */
export function ActionSheet({ title, actions, onClose }) {
  const guard = useGuard();
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="action-list">
        {actions.filter(Boolean).map((a) => (
          <button
            key={a.label}
            type="button"
            className={`action-item${a.danger ? ' danger' : ''}`}
            onClick={guard(() => {
              onClose();
              a.onClick();
            })}
          >
            {a.icon && <span className="action-icon">{a.icon}</span>}
            {a.label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
