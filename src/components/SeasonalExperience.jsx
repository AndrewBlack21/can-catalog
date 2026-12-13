import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Snowflake, Sparkles } from 'lucide-react';
import { isSupabaseConfigured } from '../lib/supabaseConfig.js';
import { getSupabase } from '../lib/supabaseClient.js';
import { fetchSeasonalTheme, setSeasonalThemeCache } from '../lib/seasonalThemeCache.js';
import '../styles/seasonal.css';
import '../styles/christmas-preview.css';

const DEFAULT_THEME = 'forest-red';
const THEMES = new Set(['forest-red', 'forest-gold', 'winter-blue', 'custom']);
const DEFAULT_CUSTOMIZATION = {
  colors: {
    pageBackground:'#fffcf6', surface:'#f5ebdd', text:'#29251f', mutedText:'#756c62',
    primary:'#23462f', secondary:'#b74a42', buttonBackground:'#23462f', buttonHoverBackground:'#172f20', buttonText:'#ffffff',
    highlightBackground:'#f0d8d4', highlightText:'#23462f', border:'#e7d8c9'
  },
  decoration:'snow', snowEnabled:true, glowEnabled:true, heroImageUrl:'', seasonEnabled:true, garlandEnabled:true, garlandColor:'#E3B65C', footer:{background:'#14301F',text:'#FFF4E0',highlight:'#E3B65C'}, typography:{headingFont:'Playfair Display'}, hero:{imageUrl:'',alt:'',fit:'cover',badge:''}, infinitePayFollowTheme:false
};
const COLOR_VARIABLES = {
  pageBackground:'--paper', surface:'--cream', text:'--ink', mutedText:'--muted',
  primary:'--forest', secondary:'--sage', buttonBackground:'--seasonal-button-bg',
  buttonText:'--seasonal-button-text', buttonHoverBackground:'--seasonal-button-hover-bg', highlightBackground:'--seasonal-highlight-bg',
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


const PARTICLES = Array.from({ length: 30 }, (_, index) => ({ left: (index * 31 + 11) % 100, delay: -((index * 1.41) % 12), duration: 8 + ((index * 5) % 9), size: 7 + ((index * 7) % 13), drift: ((index * 17) % 90) - 45, opacity: 0.35 + ((index * 13) % 60) / 100 }));
function normalizeTheme(data) {
  return {
    theme: data?.theme && THEMES.has(data.theme) ? data.theme : DEFAULT_THEME,
    customization: {
      ...DEFAULT_CUSTOMIZATION,
      ...(data?.customization || {}),
      colors: { ...DEFAULT_CUSTOMIZATION.colors, ...(data?.customization?.colors || {}) },
    },
  };
}

export default function SeasonalExperience({ children }) {
  const location = useLocation();
  const [theme, setTheme] = useState(DEFAULT_THEME);
  const [customization, setCustomization] = useState(DEFAULT_CUSTOMIZATION);
  const [isMobileDevice, setIsMobileDevice] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 700px), (pointer: coarse)').matches;
  });
  const [isToggleCompact, setIsToggleCompact] = useState(false);
  const [snowEnabled, setSnowEnabled] = useState(() => {
    try { return window.localStorage.getItem('can-seasonal-snow') !== 'off'; }
    catch { return true; }
  });

  useEffect(() => {
    const mobileQuery = window.matchMedia('(max-width: 700px), (pointer: coarse)');
    const updateDeviceType = event => setIsMobileDevice(event.matches);
    setIsMobileDevice(mobileQuery.matches);

    if (mobileQuery.addEventListener) {
      mobileQuery.addEventListener('change', updateDeviceType);
      return () => mobileQuery.removeEventListener('change', updateDeviceType);
    }

    // Compatibilidade com versões antigas do Safari/iOS.
    mobileQuery.addListener(updateDeviceType);
    return () => mobileQuery.removeListener(updateDeviceType);
  }, []);

  useEffect(() => {
    const updateCompactState = () => setIsToggleCompact(window.scrollY > 180);
    updateCompactState();
    window.addEventListener('scroll', updateCompactState, { passive: true });
    return () => window.removeEventListener('scroll', updateCompactState);
  }, []);

  const applyTheme = useCallback(data => {
    if (!data) return;
    const normalized = normalizeTheme(data);
    setTheme(normalized.theme);
    setCustomization(normalized.customization);
  }, []);

  const loadTheme = useCallback(async (force = false) => {
    if (!isSupabaseConfigured) return;
    try {
      const client = await getSupabase();
      if (!client) return;

      const data = await fetchSeasonalTheme(async () => {
        const { data: settings, error } = await client
          .from('site_seasonal_settings')
          .select('theme, customization')
          .eq('id', 1)
          .maybeSingle();
        if (error) throw error;
        return settings;
      }, { force });
      applyTheme(data);
    } catch (error) {
      console.error('Não foi possível carregar o tema sazonal:', error);
    }
  }, [applyTheme]);

  useEffect(() => {
    loadTheme();
    const onFocus = () => loadTheme();
    const refresh = event => {
      if (event?.detail?.theme) {
        setSeasonalThemeCache(event.detail);
        applyTheme(event.detail);
      } else {
        loadTheme(true);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') loadTheme();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('can-seasonal-settings-updated', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('can-seasonal-settings-updated', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadTheme, applyTheme]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.seasonalTheme = theme;
    root.dataset.season = customization.seasonEnabled === false ? 'none' : 'natal';
    root.dataset.garland = customization.garlandEnabled === false ? 'off' : 'on';
    root.style.setProperty('--garland-light-color', customization.garlandColor || '#E3B65C');
    root.style.setProperty('--footer-custom-bg', customization.footer?.background || '#14301F');
    root.style.setProperty('--footer-custom-text', customization.footer?.text || '#FFF4E0');
    root.style.setProperty('--footer-custom-highlight', customization.footer?.highlight || '#E3B65C');
    const heroUrl = customization.hero?.imageUrl || '';
    root.dataset.customHero = heroUrl.startsWith('https://') ? 'on' : 'off';
    root.style.setProperty('--custom-hero-image', heroUrl.startsWith('https://') ? 'url("' + heroUrl.replace(/"/g, '') + '")' : 'none');
    root.style.setProperty('--custom-hero-fit', customization.hero?.fit || 'cover');
    root.style.setProperty('--custom-hero-position', `${customization.hero?.positionX ?? 50}% ${customization.hero?.positionY ?? 50}%`);
    root.dataset.seasonalDecoration = customization.decoration || 'snow';
    root.dataset.seasonalGlow = customization.glowEnabled ? 'on' : 'off';
    Object.entries(COLOR_VARIABLES).forEach(([key, variable]) => {
      const value = customization.colors?.[key];
      if (value && /^#[0-9a-f]{6}$/i.test(value)) root.style.setProperty(variable, value);
    });
    const overlayColor = /^#[0-9a-f]{6}$/i.test(customization.heroBackgroundOverlayColor || '') ? customization.heroBackgroundOverlayColor : '#fffcf6';
    const overlayOpacity = Math.min(100, Math.max(0, Number(customization.heroBackgroundOverlayOpacity ?? 82)));
    root.style.setProperty('--seasonal-hero-overlay-color', overlayColor);
    root.style.setProperty('--seasonal-hero-overlay-opacity', `${overlayOpacity}%`);
    const imageUrl = customization.heroImageUrl?.trim();
    if (imageUrl && /^https:\/\//i.test(imageUrl)) {
      root.style.setProperty('--seasonal-hero-image', `url("${imageUrl.replace(/["\\\\]/g, '')}")`);
    } else {
      root.style.removeProperty('--seasonal-hero-image');
    }
    return () => {
      root.removeAttribute('data-seasonal-theme');
      root.removeAttribute('data-season');
      root.removeAttribute('data-garland');
      root.removeAttribute('data-custom-hero');
      ['--garland-light-color','--footer-custom-bg','--footer-custom-text','--footer-custom-highlight','--custom-hero-image','--custom-hero-fit','--seasonal-hero-overlay-color','--seasonal-hero-overlay-opacity'].forEach(v=>root.style.removeProperty(v));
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
  const showDecoration = customization.snowEnabled !== false && snowEnabled && customization.decoration !== 'none';
  const showSnow = showDecoration && customization.decoration === 'snow';
  const showParticles = showDecoration && ['sparkles', 'confetti'].includes(customization.decoration);
  const particleSet = isMobileDevice ? PARTICLES.slice(0, 16) : PARTICLES;
  // Menos elementos no celular para preservar fluidez e bateria.
  const visibleFlakes = isMobileDevice ? FLAKES.slice(0, 14) : FLAKES;

  return (
    <>
      {children}
      {!isAdminRoute && (
        <>
          {showSnow && (
            <div className="seasonal-snow" aria-hidden="true">
              {visibleFlakes.map((flake, index) => (
                <span className="seasonal-snowflake" key={index} style={{
                  '--snow-left': `${flake.left}%`, '--snow-delay': `${flake.delay}s`,
                  '--snow-duration': `${flake.duration}s`, '--snow-size': `${flake.size}px`,
                  '--snow-drift': `${flake.drift}px`, '--snow-opacity': flake.opacity,
                  '--snow-static-top': `${(index * 29 + 8) % 88}vh`,
                }} />
              ))}
            </div>
          )}
          {showParticles && (
            <div className={`seasonal-particles seasonal-${customization.decoration}`} aria-hidden="true">
              {particleSet.map((particle, index) => <span key={index} style={{
                '--particle-left': `${particle.left}%`, '--particle-delay': `${particle.delay}s`,
                '--particle-duration': `${particle.duration}s`, '--particle-size': `${particle.size}px`,
                '--particle-drift': `${particle.drift}px`, '--particle-opacity': particle.opacity,
              }} />)}
            </div>
          )}
          {customization.snowEnabled !== false && customization.decoration !== 'none' && (
            <button type="button" className={`seasonal-snow-toggle${isToggleCompact ? " is-compact" : ""}`} onClick={toggleSnow} aria-pressed={snowEnabled}
              aria-label={snowEnabled ? 'Desativar efeito decorativo' : 'Ativar efeito decorativo'} title={snowEnabled ? 'Desativar efeito' : 'Ativar efeito'}>
              {customization.decoration === 'snow' ? <Snowflake size={17} aria-hidden="true" /> : <Sparkles size={17} aria-hidden="true" />}
              <span>{snowEnabled ? 'Efeito ligado' : 'Efeito desligado'}</span>
            </button>
          )}
        </>
      )}
    </>
  );
}
