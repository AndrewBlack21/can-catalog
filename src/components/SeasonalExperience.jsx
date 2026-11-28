import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Snowflake } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import '../styles/seasonal.css';

const DEFAULT_THEME = 'forest-red';
const THEMES = new Set(['forest-red', 'forest-gold', 'winter-blue']);
const FLAKES = Array.from({ length: 26 }, (_, index) => ({
  left: (index * 37 + 7) % 100,
  delay: -((index * 1.73) % 16),
  duration: 11 + ((index * 7) % 10),
  size: 5 + ((index * 11) % 8),
  drift: ((index * 13) % 70) - 35,
  opacity: 0.38 + ((index * 17) % 55) / 100,
}));

export default function SeasonalExperience({ children }) {
  const location = useLocation();
  const [theme, setTheme] = useState(DEFAULT_THEME);
  const [snowEnabled, setSnowEnabled] = useState(() => {
    try {
      return window.localStorage.getItem('can-seasonal-snow') !== 'off';
    } catch {
      return true;
    }
  });

  const loadTheme = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('site_seasonal_settings')
      .select('theme')
      .eq('id', 1)
      .maybeSingle();
    if (!error && data?.theme && THEMES.has(data.theme)) setTheme(data.theme);
  }, []);

  useEffect(() => {
    loadTheme();
    const refresh = () => loadTheme();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('can-seasonal-settings-updated', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('can-seasonal-settings-updated', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadTheme]);

  useEffect(() => {
    document.documentElement.dataset.seasonalTheme = theme;
    return () => {
      delete document.documentElement.dataset.seasonalTheme;
    };
  }, [theme]);

  function toggleSnow() {
    setSnowEnabled(current => {
      const next = !current;
      try {
        window.localStorage.setItem('can-seasonal-snow', next ? 'on' : 'off');
      } catch {
        // A preferência continua válida durante esta sessão.
      }
      return next;
    });
  }

  const isAdminRoute = location.pathname.startsWith('/adm');

  return (
    <>
      {children}
      {!isAdminRoute && (
        <>
          {snowEnabled && (
            <div className="seasonal-snow" aria-hidden="true">
              {FLAKES.map((flake, index) => (
                <span
                  className="seasonal-snowflake"
                  key={index}
                  style={{
                    '--snow-left': `${flake.left}%`,
                    '--snow-delay': `${flake.delay}s`,
                    '--snow-duration': `${flake.duration}s`,
                    '--snow-size': `${flake.size}px`,
                    '--snow-drift': `${flake.drift}px`,
                    '--snow-opacity': flake.opacity,
                  }}
                />
              ))}
            </div>
          )}
          <button
            type="button"
            className="seasonal-snow-toggle"
            onClick={toggleSnow}
            aria-pressed={snowEnabled}
            aria-label={snowEnabled ? 'Desativar animação de neve' : 'Ativar animação de neve'}
            title={snowEnabled ? 'Desativar neve' : 'Ativar neve'}
          >
            <Snowflake size={17} aria-hidden="true" />
            <span>{snowEnabled ? 'Neve ligada' : 'Neve desligada'}</span>
          </button>
        </>
      )}
    </>
  );
}
