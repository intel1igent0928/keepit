import { translate } from '../i18n/index.js';
import { botLink } from '../telegram/gate.js';
import { Band, LogoMark } from './Band.jsx';

/** Заглушка для обычного браузера: KeepIt работает только внутри Telegram. */
export function OutsideTelegram({ lang = 'ru', reason = 'outside' }) {
  const t = (key) => translate(lang, key);
  const link = botLink();
  return (
    <main className="onb">
      <Band full className="welcome">
        <div className="welcome-logo"><LogoMark size={68} /></div>
        <h1 className="welcome-title">{t('gate.title')}</h1>
        <p className="welcome-text">{t(reason === 'invalid' ? 'gate.invalid' : 'gate.text')}</p>
        <div className="welcome-settings">
          {link ? (
            <a className="welcome-cta gate-cta" href={link}>{t('gate.button')}</a>
          ) : (
            <p className="welcome-text">{t('gate.noLink')}</p>
          )}
        </div>
      </Band>
    </main>
  );
}
