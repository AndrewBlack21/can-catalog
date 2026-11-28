import { useEffect, useState } from 'react';
import { Check, Palette, Snowflake } from 'lucide-react';
import { supabase } from '../../lib/supabase.js';

const PALETTES = [
  { id: 'forest-red', name: 'Verde e vermelho', description: 'Natal tradicional', colors: ['#23462f', '#b74a42', '#f5ebdd'] },
  { id: 'forest-gold', name: 'Verde e dourado', description: 'Natal elegante', colors: ['#33452f', '#b99a54', '#f2ebdd'] },
  { id: 'winter-blue', name: 'Azul e neve', description: 'Inverno contemporâneo', colors: ['#24445b', '#8c afc3'.replace(' ', ''), '#eaf1f5'] },
];

export default function SeasonalSettings() {
  const [theme, setTheme] = useState('forest-red');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error: loadError } = await supabase
        .from('site_seasonal_settings')
        .select('theme')
        .eq('id', 1)
        .maybeSingle();
      if (!active) return;
      if (loadError) setError('Não foi possível carregar as configurações. Aplique a migration sazonal no Supabase.');
      else if (data?.theme) setTheme(data.theme);
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, []);

  async function saveTheme() {
    setSaving(true);
    setError('');
    setNotice('');
    const { error: saveError } = await supabase
      .from('site_seasonal_settings')
      .update({ theme, updated_at: new Date().toISOString() })
      .eq('id', 1);
    if (saveError) {
      setError('Não foi possível salvar a paleta. Verifique se a migration foi aplicada e tente novamente.');
    } else {
      setNotice('Paleta atualizada para todos os visitantes.');
      window.dispatchEvent(new Event('can-seasonal-settings-updated'));
    }
    setSaving(false);
  }

  return (
    <section className="seasonal-admin-panel" aria-labelledby="seasonal-admin-title">
      <div className="seasonal-admin-heading">
        <div className="seasonal-admin-icon"><Palette size={19} /></div>
        <div>
          <span className="eyebrow"><Snowflake size={13} /> EDIÇÃO ESPECIAL</span>
          <h2 id="seasonal-admin-title">Personalização de Natal</h2>
          <p>Escolha a identidade visual que será exibida para todos os visitantes do catálogo.</p>
        </div>
      </div>
      {loading ? <p className="seasonal-admin-help">Carregando configuração...</p> : (
        <>
          <div className="seasonal-palette-grid">
            {PALETTES.map(palette => (
              <button
                type="button"
                key={palette.id}
                className={theme === palette.id ? 'seasonal-palette-card selected' : 'seasonal-palette-card'}
                onClick={() => setTheme(palette.id)}
                aria-pressed={theme === palette.id}
              >
                <span className="seasonal-palette-swatches">
                  {palette.colors.map(color => <i key={color} style={{ backgroundColor: color }} />)}
                </span>
                <strong>{palette.name}</strong>
                <small>{palette.description}</small>
                {theme === palette.id && <span className="seasonal-palette-check"><Check size={14} /> Selecionada</span>}
              </button>
            ))}
          </div>
          <div className="seasonal-admin-actions">
            <span className="seasonal-admin-help">A alteração será compartilhada com todos os dispositivos.</span>
            <button type="button" className="button button-dark" onClick={saveTheme} disabled={saving || theme === ''}>
              {saving ? 'Salvando...' : 'Publicar paleta'}
            </button>
          </div>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="admin-success" role="status">{notice}</p>}
    </section>
  );
}
