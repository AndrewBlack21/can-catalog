import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Snowflake } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import '../styles/seasonal.css';

const DEFAULT_THEME = 'forest-red';
const THEMES = new Set(['forest-red', 'forest-gold', 'winter-blue', 'custom']);
const DEFAULT_CUSTOMIZATION = {
  colors: {
    pageBackground:'#fffcf6', surface:'#f5ebdd', text:'#29251f', mutedText:'#756c62',
    primary:'#23462f', secondary:'#b74a42', buttonBackground:'#23462f', buttonText:'#ffffff',
    highlightBackground:'#f0d8d4', highlightText:'#23462f', border:'#e7d8c9'
  },
  decoration:'snow', snowEnabled:true, glowEnabled:true, heroImageUrl:''
};
const COLOR_VARIABLES = {
  pageBackground:'--paper', surface:'--cream', text:'--ink', mutedText:'--muted',
  primary:'--forest', secondary:'--sage', buttonBackground:'--seasonal-button-bg',
  buttonText:'--seasonal-button-text', highlightBackground:'--seasonal-highlight-bg',
  highlightText:'--seasonal-highlight-text', border:'--line'
};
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
  const [customization, setCustomization] = useState(DEFAULT_CUSTOMIZATION);
  const [snowEnabled, setSnowEnabled] = useState(() => {
    try { return window.localStorage.getItem('can-seasonal-snow') !== 'off'; }
    catch { return true; }
  });

  const loadTheme = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.from('site_seasonal_settings')
      .select('theme, customization').eq('id', 1).maybeSingle();
    if (!error && data) {
      if (data.theme && THEMES.has(data.theme)) setTheme(data.theme);
      if (data.customization) setCustomization({
        ...DEFAULT_CUSTOMIZATION,
        ...data.customization,
        colors: { ...DEFAULT_CUSTOMIZATION.colors, ...(data.customization.colors || {}) },
      });
    }
  }, []);

  useEffect(() => {
    loadTheme();
    const refresh = () => loadTheme();
    const onVisibility = () => { if (document.visibilityState === 'visible') refresh(); };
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
    const root = document.documentElement;
    root.dataset.seasonalTheme = theme;
    root.dataset.seasonalDecoration = customization.decoration || 'snow';
    root.dataset.seasonalGlow = customization.glowEnabled ? 'on' : 'off';
    Object.entries(COLOR_VARIABLES).forEach(([key, variable]) => {
      const value = customization.colors?.[key];
      if (value && /^#[0-9a-f]{6}$/i.test(value)) root.style.setProperty(variable, value);
    });
    const imageUrl = customization.heroImageUrl?.trim();
    if (imageUrl && /^https:\/\//i.test(imageUrl)) {
      root.style.setProperty('--seasonal-hero-image', `url("${imageUrl.replace(/["\\\\]/g, '')}")`);
    } else {
      root.style.removeProperty('--seasonal-hero-image');
    }
    return () => {
      root.removeAttribute('data-seasonal-theme');
      root.removeAttribute('data-seasonal-decoration');
      root.removeAttribute('data-seasonal-glow');
      Object.values(COLOR_VARIABLES).forEach(variable => root.style.removeProperty(variable));
      root.style.removeProperty('--seasonal-hero-image');
    };
  }, [theme, customization]);

  function toggleSnow() {
    setSnowEnabled(current => {
      const next = !current;
      try { window.localStorage.setItem('can-seasonal-snow', next ? 'on' : 'off'); } catch { /* session only */ }
      return next;
    });
  }

  const isAdminRoute = location.pathname.startsWith('/adm');
  const showSnow = customization.snowEnabled !== false && snowEnabled && customization.decoration === 'snow';

  return (
    <>
      {children}
      {!isAdminRoute && (
        <>
          {showSnow && (
            <div className="seasonal-snow" aria-hidden="true">
              {FLAKES.map((flake, index) => (
                <span className="seasonal-snowflake" key={index} style={{
                  '--snow-left': `${flake.left}%`, '--snow-delay': `${flake.delay}s`,
                  '--snow-duration': `${flake.duration}s`, '--snow-size': `${flake.size}px`,
                  '--snow-drift': `${flake.drift}px`, '--snow-opacity': flake.opacity,
                }} />
              ))}
            </div>
          )}
          {customization.snowEnabled !== false && customization.decoration === 'snow' && (
            <button type="button" className="seasonal-snow-toggle" onClick={toggleSnow}
              aria-pressed={snowEnabled}
              aria-label={snowEnabled ? 'Desativar animação de neve' : 'Ativar animação de neve'}
              title={snowEnabled ? 'Desativar neve' : 'Ativar neve'}>
              <Snowflake size={17} aria-hidden="true" />
              <span>{snowEnabled ? 'Neve ligada' : 'Neve desligada'}</span>
            </button>
          )}
        </>
      )}
    </>
  );
}
