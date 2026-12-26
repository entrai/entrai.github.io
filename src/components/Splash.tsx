import { useEffect, useState } from 'react';
import { APP_NAME, LOGO } from '../lib/brand';
import { settings } from '../lib/settings';

const SEEN = 'entraai:entrada';

function alreadySeen() {
  try {
    if (sessionStorage.getItem(SEEN)) return true;
    sessionStorage.setItem(SEEN, '1');
  } catch {
    /* sem armazenamento: mostra */
  }
  return false;
}
const seen = alreadySeen();

/**
 * Entrada do app: a logo fica parada no lugar, a luz dá a volta na casa, o nome
 * aparece e o app abre direto, sem zoom nem esmaecer. Uma vez por abertura; um
 * toque pula. O app carrega por baixo enquanto isso.
 */
export function Splash() {
  const [open, setOpen] = useState(!seen && settings().intro);

  useEffect(() => {
    if (!open) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setOpen(false), reduced ? 900 : 2100);
    return () => clearTimeout(timer);
  }, [open]);

  if (!open) return null;
  return (
    <div className="entrada" onClick={() => setOpen(false)} role="presentation">
      <div className="entrada-cena">
        <div className="entrada-logo">
          <img src={LOGO} alt="" decoding="sync" width={224} height={224} />
          <svg viewBox="0 0 224 224" aria-hidden>
            <defs>
              <linearGradient id="entrada-luz" x1="0" x2="1">
                <stop offset="0" stopColor="#3fd0e4" />
                <stop offset="1" stopColor="#ffb347" />
              </linearGradient>
            </defs>
            <ellipse cx="112" cy="130" rx="86" ry="38" pathLength={100} />
          </svg>
          <span className="entrada-brilho" />
        </div>
        <p className="entrada-nome" aria-label={APP_NAME}>
          {[...APP_NAME].map((letter, i, all) => (
            <span key={i} aria-hidden className={i >= all.length - 2 ? 'entrada-ai' : undefined} style={{ animationDelay: `${900 + i * 70}ms` }}>{letter}</span>
          ))}
        </p>
      </div>
    </div>
  );
}
