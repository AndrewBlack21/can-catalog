import { lazy, Suspense, useEffect, useState } from 'react';
import { Check, Palette, Snowflake, Sparkles, Image as ImageIcon, RotateCcw } from 'lucide-react';
import { supabase } from '../../lib/supabase.js';
import { fetchSeasonalTheme, setSeasonalThemeCache } from '../../lib/seasonalThemeCache.js';

const HeroCropEditor = lazy(() => import('./HeroCropEditor.jsx'));

const PRESETS = [
  { id: 'forest-red', name: 'Natal clássico', description: 'Verde profundo, vermelho e creme.', colors: { pageBackground:'#fffcf6', surface:'#f5ebdd', text:'#29251f', mutedText:'#756c62', primary:'#23462f', secondary:'#b74a42', buttonBackground:'#23462f', buttonHoverBackground:'#172f20', buttonText:'#ffffff', highlightBackground:'#f0d8d4', highlightText:'#23462f', border:'#e7d8c9' } },
  { id: 'forest-gold', name: 'Natal dourado', description: 'Verde floresta, dourado e tons quentes.', colors: { pageBackground:'#faf8f1', surface:'#f2ebdd', text:'#28271f', mutedText:'#777466', primary:'#33452f', secondary:'#b99a54', buttonBackground:'#33452f', buttonHoverBackground:'#1d2b20', buttonText:'#ffffff', highlightBackground:'#e9dfc6', highlightText:'#33452f', border:'#e3ddcc' } },
  { id: 'winter-blue', name: 'Inverno', description: 'Azul frio, gelo e branco.', colors: { pageBackground:'#f7fafc', surface:'#eaf1f5', text:'#202a32', mutedText:'#687681', primary:'#24445b', secondary:'#8cafc3', buttonBackground:'#24445b', buttonHoverBackground:'#162d3d', buttonText:'#ffffff', highlightBackground:'#d9e7ef', highlightText:'#24445b', border:'#dce5eb' } },
];

const COLOR_FIELDS = [
  ['pageBackground', 'Fundo da página', 'Altera o fundo geral das telas públicas.'],
  ['surface', 'Fundos de cards e seções', 'Altera superfícies de cards, áreas de busca e blocos de conteúdo.'],
  ['text', 'Textos principais', 'Altera títulos, nomes de produtos e textos de leitura.'],
  ['mutedText', 'Textos secundários', 'Altera descrições, legendas e informações auxiliares.'],
  ['primary', 'Cor principal', 'Altera elementos de identidade, cabeçalho, links e áreas de destaque.'],
  ['secondary', 'Cor secundária', 'Altera detalhes decorativos, etiquetas e pequenos realces.'],
  ['buttonBackground', 'Fundo dos botões', 'Altera o fundo normal dos botões de ação.'],
  ['buttonHoverBackground', 'Fundo dos botões ao passar o mouse ou tocar', 'Altera a cor de destaque dos botões no hover, ao tocar ou ao receber foco.'],
  ['buttonText', 'Texto dos botões', 'Altera a cor dos textos dentro dos botões.'],
  ['highlightBackground', 'Fundo dos destaques', 'Altera vitrines, banners e blocos em evidência.'],
  ['highlightText', 'Texto dos destaques', 'Altera o texto dentro das vitrines e áreas em evidência.'],
  ['border', 'Bordas e divisórias', 'Altera contornos de cards, campos e separadores.'],
];

const DEFAULTS = {
  colors: PRESETS[0].colors,
  decoration: 'snow',
  snowEnabled: true,
  glowEnabled: true,
  heroImageUrl: '', heroBackgroundOverlayColor:'#fffcf6', heroBackgroundOverlayOpacity:82, seasonEnabled:true, garlandEnabled:true, garlandColor:'#E3B65C', footer:{background:'#14301F',text:'#FFF4E0',highlight:'#E3B65C'}, typography:{headingFont:'Playfair Display'}, hero:{imageUrl:'',alt:'',fit:'cover',badge:''}, infinitePayFollowTheme:false,
};

export default function SeasonalSettings() {
  const [theme, setTheme] = useState('forest-red');
  const [customization, setCustomization] = useState(DEFAULTS);
  const [hexDrafts, setHexDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [heroFile, setHeroFile] = useState(null);
  const [heroPreviewUrl, setHeroPreviewUrl] = useState('');
  const [backgroundFile, setBackgroundFile] = useState(null);
  const [backgroundPreviewUrl, setBackgroundPreviewUrl] = useState('');
  const [cropEditorOpen, setCropEditorOpen] = useState(false);
  const [cropEditorError, setCropEditorError] = useState('');

  useEffect(() => {
    if (!heroFile) { setHeroPreviewUrl(''); return undefined; }
    const previewUrl = URL.createObjectURL(heroFile);
    setHeroPreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [heroFile]);

  useEffect(() => {
    if (!backgroundFile) { setBackgroundPreviewUrl(''); return undefined; }
    const previewUrl = URL.createObjectURL(backgroundFile);
    setBackgroundPreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [backgroundFile]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await fetchSeasonalTheme(async () => {
          const { data: settings, error: loadError } = await supabase
            .from('site_seasonal_settings')
            .select('theme, customization')
            .eq('id', 1)
            .maybeSingle();
          if (loadError) throw loadError;
          return settings;
        });
        if (!active) return;
        if (data) {
          setTheme(data.theme || 'forest-red');
          const loadedColors = { ...DEFAULTS.colors, ...(data.customization?.colors || {}) };
          setCustomization({ ...DEFAULTS, ...(data.customization || {}), colors: loadedColors });
          setHexDrafts(Object.fromEntries(Object.entries(loadedColors).map(([key, value]) => [key, value.toUpperCase()])));
        }
      } catch {
        if (active) setError('Não foi possível carregar as configurações. Confira a migration no Supabase.');
      }
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, []);

  function choosePreset(preset) {
    setTheme(preset.id);
    setCustomization(current => ({ ...current, colors: { ...preset.colors } }));
    setHexDrafts(Object.fromEntries(Object.entries(preset.colors).map(([key, value]) => [key, value.toUpperCase()])));
  }

  function updateColor(key, value) {
    setTheme('custom');
    setCustomization(current => ({ ...current, colors: { ...current.colors, [key]: value } }));
    setHexDrafts(current => ({ ...current, [key]: value.toUpperCase() }));
  }

  function updateHexColor(key, rawValue) {
    if (!/^#?[0-9a-fA-F]{0,6}$/.test(rawValue)) return;
    const value = `#${rawValue.replace(/^#/, '').toUpperCase()}`;
    setHexDrafts(current => ({ ...current, [key]: value }));
    if (/^#[0-9A-F]{6}$/.test(value)) {
      setTheme('custom');
      setCustomization(current => ({ ...current, colors: { ...current.colors, [key]: value } }));
    }
  }

  function updateSetting(key, value) {
    setCustomization(current => ({ ...current, [key]: value }));
  }

  async function saveTheme() {
    setSaving(true);
    setError('');
    setNotice('');
    const imageUrl = customization.heroImageUrl.trim();
    if (imageUrl && !/^https:\/\//i.test(imageUrl)) {
      setError('A imagem de fundo precisa usar um endereço HTTPS válido.');
      setSaving(false);
      return;
    }
    if (!heroFile && customization.hero?.imageUrl && !customization.hero.imageUrl.startsWith('https://')) {
      setError('A URL da imagem do Hero precisa começar com HTTPS.');
      setSaving(false);
      return;
    }
    const uploadSiteImage = async (file, action) => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Sua sessão expirou. Entre novamente.');
      const signResponse = await fetch('/api/cloudinary-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ action, fileSize: file.size, fileType: file.type || file.name.split('.').pop()?.toLowerCase() })
      });
      const signed = await signResponse.json().catch(() => ({}));
      if (!signResponse.ok) throw new Error(signed.error || 'Não foi possível preparar o upload.');
      const body = new FormData();
      body.append('file', file);
      body.append('api_key', signed.apiKey);
      body.append('timestamp', String(signed.timestamp));
      body.append('folder', signed.folder);
      body.append('upload_preset', signed.uploadPreset);
      body.append('signature', signed.signature);
      const uploadResponse = await fetch(`https://api.cloudinary.com/v1_1/${signed.cloudName}/image/upload`, { method: 'POST', body });
      const uploaded = await uploadResponse.json().catch(() => ({}));
      if (!uploadResponse.ok || !uploaded.secure_url || !uploaded.public_id) throw new Error(uploaded.error?.message || 'O Cloudinary não conseguiu enviar a imagem.');
      const verified = await fetch('/api/cloudinary-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          action: 'verify-site-upload',
          siteAsset: action === 'sign-hero-upload' ? 'hero' : 'background',
          publicId: uploaded.public_id,
          resourceType: uploaded.resource_type || 'image',
          fileSize: file.size,
          fileType: file.type || file.name.split('.').pop()?.toLowerCase()
        })
      });
      const verification = await verified.json().catch(() => ({}));
      if (!verified.ok || !verification.secureUrl) throw new Error(verification.error || 'Não foi possível validar a imagem enviada.');
      return verification.secureUrl;
    };
    let nextCustomization = customization;
    if (backgroundFile) {
      const extension = backgroundFile.name.split('.').pop()?.toLowerCase();
      const validImage = ['image/png','image/jpeg','image/webp','image/avif'].includes(backgroundFile.type) || ['png','jpg','jpeg','webp','avif'].includes(extension);
      if (!validImage || backgroundFile.size > 5 * 1024 * 1024) {
        setError('Envie uma imagem de fundo PNG, JPG, WebP ou AVIF de até 5 MB.'); setSaving(false); return;
      }
      try { nextCustomization = { ...nextCustomization, heroImageUrl: await uploadSiteImage(backgroundFile, 'sign-background-upload') }; }
      catch (uploadError) { setError(`Não foi possível enviar a imagem de fundo: ${uploadError.message}`); setSaving(false); return; }
    }
    if (heroFile) {
      const extension = heroFile.name.split('.').pop()?.toLowerCase();
      const validImage = ['image/png','image/jpeg','image/webp','image/avif'].includes(heroFile.type)
        || ['png','jpg','jpeg','webp','avif'].includes(extension);
      if (!validImage || heroFile.size > 5 * 1024 * 1024) {
        setError('Envie uma imagem PNG, JPG, WebP ou AVIF de até 5 MB.');
        setSaving(false);
        return;
      }
      try {
        const heroUrl = await uploadSiteImage(heroFile, 'sign-hero-upload');
        nextCustomization = { ...nextCustomization, hero: { ...(nextCustomization.hero || {}), imageUrl: heroUrl } };
      } catch (uploadError) {
        setError(`Não foi possível enviar a imagem do Hero: ${uploadError.message}`);
        setSaving(false);
        return;
      }
    }
    const { data, error: saveError } = await supabase
      .from('site_seasonal_settings')
      .update({ theme, customization: nextCustomization, updated_at: new Date().toISOString() })
      .eq('id', 1)
      .select('id')
      .maybeSingle();
    if (saveError || !data) {
      setError(saveError?.message || 'Nenhuma configuração foi atualizada. Verifique sua permissão de administrador.');
    } else {
      setCustomization(nextCustomization);
      setHeroFile(null);
      setBackgroundFile(null);
      const publishedSettings = { theme, customization: nextCustomization };
      setSeasonalThemeCache(publishedSettings);
      setNotice('Tema publicado. A configuração foi salva no Supabase e será compartilhada com todos os visitantes.');
      window.dispatchEvent(new CustomEvent('can-seasonal-settings-updated', { detail: publishedSettings }));
    }
    setSaving(false);
  }

  return (
    <section className="seasonal-admin-panel" aria-labelledby="seasonal-admin-title">
      <div className="seasonal-admin-heading">
        <div className="seasonal-admin-icon"><Palette size={19} /></div>
        <div>
          <span className="eyebrow"><Snowflake size={13} /> IDENTIDADE VISUAL GLOBAL</span>
          <h2 id="seasonal-admin-title">Personalização do site</h2>
          <p>Monte um tema completo. Ao publicar, todos os visitantes verão as mesmas cores e efeitos em qualquer dispositivo.</p>
        </div>
      </div>

      {loading ? <p className="seasonal-admin-help">Carregando configuração...</p> : (
        <>
          <div className="seasonal-custom-section">
            <h3>1. Comece por um tema pronto</h3>
            <p>Os temas prontos preenchem as cores abaixo. Você pode ajustar qualquer cor depois.</p>
            <div className="seasonal-palette-grid">
              {PRESETS.map(preset => (
                <button type="button" key={preset.id} className={theme === preset.id ? 'seasonal-palette-card selected' : 'seasonal-palette-card'} onClick={() => choosePreset(preset)} aria-pressed={theme === preset.id}>
                  <span className="seasonal-palette-swatches">{[preset.colors.primary, preset.colors.secondary, preset.colors.surface, preset.colors.pageBackground].map(color => <i key={color} style={{ backgroundColor: color }} />)}</span>
                  <strong>{preset.name}</strong>
                  <small>{preset.description}</small>
                  {theme === preset.id && <span className="seasonal-palette-check"><Check size={14} /> Selecionado</span>}
                </button>
              ))}
            </div>
          </div>

          <div className="seasonal-custom-section">
            <h3>2. Escolha as cores individualmente</h3>
            <p>Cada controle explica exatamente qual parte do site será alterada. A prévia mostra as cores selecionadas.</p>
            <div className="seasonal-color-grid">
              {COLOR_FIELDS.map(([key, label, description]) => (
                <label className="seasonal-color-field" key={key}>
                  <span className="seasonal-color-label">{label}</span>
                  <span className="seasonal-color-control">
                    <input type="color" value={customization.colors[key]} onChange={event => updateColor(key, event.target.value)} aria-label={`Seletor de cor: ${label}`} />
                    <span className="seasonal-hex-input">
                      <input
                        type="text"
                        value={hexDrafts[key] ?? customization.colors[key].toUpperCase()}
                        onChange={event => updateHexColor(key, event.target.value)}
                        onBlur={() => setHexDrafts(current => ({ ...current, [key]: customization.colors[key].toUpperCase() }))}
                        aria-label={`Código hexadecimal de ${label}`}
                        placeholder="#FFFFFF"
                        maxLength={7}
                        spellCheck="false"
                        autoCapitalize="characters"
                        inputMode="text"
                      />
                    </span>
                  </span>
                  <small>{description}</small>
                </label>
              ))}
            </div>
            <div className="seasonal-live-preview" style={{ background: customization.colors.pageBackground, color: customization.colors.text, borderColor: customization.colors.border }}>
              <div className="seasonal-preview-banner" style={{ background: customization.colors.highlightBackground, color: customization.colors.highlightText }}>
                <strong>Prévia dos destaques</strong><span>Assim ficará uma vitrine ou banner.</span>
              </div>
              <div className="seasonal-preview-copy">
                <strong style={{ color: customization.colors.primary }}>Título de exemplo</strong>
                <span style={{ color: customization.colors.mutedText }}>Texto secundário e descrição do conteúdo.</span>
                <button type="button" className="seasonal-preview-button" style={{ background: customization.colors.buttonBackground, color: customization.colors.buttonText }}>Passe o mouse ou toque aqui</button>
              </div>
            </div>
          </div>

          <div className="seasonal-custom-section">
            <h3>3. Decoração e efeitos</h3>
            <p>Os efeitos são aplicados na camada visual do site. A preferência local de neve do visitante continua independente.</p>
            <label className="seasonal-setting-field">
              <span><Sparkles size={16} /> Estilo decorativo</span>
              <select value={customization.decoration} onChange={event => updateSetting('decoration', event.target.value)}>
                <option value="snow">Neve e flocos</option>
                <option value="sparkles">Brilhos e estrelas</option>
                <option value="confetti">Confetes</option>
                <option value="none">Sem decoração</option>
              </select>
              <small>Define o estilo dos elementos decorativos sobre a página.</small>
            </label>
            <label className="seasonal-switch-row">
              <input type="checkbox" checked={customization.snowEnabled} onChange={event => updateSetting('snowEnabled', event.target.checked)} />
              <span><strong>Permitir neve no site</strong><small>Habilita o controle individual de neve para os visitantes. Desativar aqui remove a neve para todos.</small></span>
            </label>
            <label className="seasonal-switch-row">
              <input type="checkbox" checked={customization.glowEnabled} onChange={event => updateSetting('glowEnabled', event.target.checked)} />
              <span><strong>Realces luminosos</strong><small>Adiciona brilho sutil em banners, vitrines e elementos destacados.</small></span>
            </label>
          </div>

          <div className="seasonal-custom-section">
            <h3>4. Imagem de fundo opcional</h3>
            <p>Informe uma URL HTTPS de imagem. Ela será usada no fundo do banner principal, com uma camada de cor para manter a leitura. Deixe vazio para usar apenas as cores.</p>
            <label className="seasonal-setting-field">
              <span><ImageIcon size={16} /> Enviar imagem de fundo para o Cloudinary (PNG, JPG, WebP ou AVIF — até 5 MB)</span>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/avif" onChange={event => setBackgroundFile(event.target.files?.[0] || null)} />
              {backgroundFile && <small>Arquivo selecionado: {backgroundFile.name}. O upload será feito ao publicar.</small>}
            </label>
            <label className="seasonal-setting-field">
              <span>Ou URL HTTPS da imagem de fundo</span>
              <input type="url" value={customization.heroImageUrl} onChange={event => { setBackgroundFile(null); updateSetting('heroImageUrl', event.target.value); }} placeholder="https://exemplo.com/imagem.jpg" />
              <small>A imagem é decorativa; textos e botões permanecem editáveis e acessíveis.</small>
            </label>
            <div className="seasonal-background-controls">
              <label className="seasonal-color-field">
                <span className="seasonal-color-label">Cor da sobreposição</span>
                <input type="color" value={customization.heroBackgroundOverlayColor || '#fffcf6'} onChange={event => updateSetting('heroBackgroundOverlayColor', event.target.value)} />
              </label>
              <label className="seasonal-setting-field">
                <span>Intensidade da sobreposição: {customization.heroBackgroundOverlayOpacity ?? 82}%</span>
                <input type="range" min="0" max="100" value={customization.heroBackgroundOverlayOpacity ?? 82} onChange={event => updateSetting('heroBackgroundOverlayOpacity', Number(event.target.value))} />
                <small>0% mostra a imagem sem camada; 100% prioriza totalmente a cor e a leitura.</small>
              </label>
            </div>
            {(backgroundFile || customization.heroImageUrl) && (
              <div className="seasonal-background-live-preview">
                <div className="seasonal-hero-live-preview-heading"><strong>Prévia do banner principal</strong><span>Atualização em tempo real</span></div>
                <div className="seasonal-background-preview-frame" style={{
                  backgroundImage: `linear-gradient(110deg, color-mix(in srgb, ${customization.heroBackgroundOverlayColor || '#fffcf6'} ${(customization.heroBackgroundOverlayOpacity ?? 82)}%, transparent), color-mix(in srgb, ${customization.heroBackgroundOverlayColor || '#fffcf6'} ${Math.round((customization.heroBackgroundOverlayOpacity ?? 82) * 0.68)}%, transparent)), url("${backgroundPreviewUrl || customization.heroImageUrl}")`,
                  backgroundColor: customization.colors.pageBackground,
                  color: customization.colors.text
                }}>
                  <span className="seasonal-background-preview-eyebrow">CAN GROUP · COLEÇÃO ESPECIAL</span>
                  <strong>Seu próximo destaque começa aqui.</strong>
                  <p>Texto, descrição e botões continuam independentes da imagem de fundo.</p>
                  <span className="seasonal-background-preview-button" style={{background:customization.colors.buttonBackground,color:customization.colors.buttonText}}>Conheça os produtos</span>
                </div>
                <small>Esta prévia acompanha a imagem e a intensidade da sobreposição. O site só muda após salvar e publicar.</small>
              </div>
            )}
          </div>

          <div className="seasonal-custom-section">
<h3>5. Ambientação natalina e Hero</h3>
<label className="seasonal-switch-row"><input type="checkbox" checked={customization.seasonEnabled !== false} onChange={event => updateSetting('seasonEnabled',event.target.checked)} /><span><strong>Ativar tema Natal</strong><small>Desliga ambientação quando desmarcado.</small></span></label>
<label className="seasonal-switch-row"><input type="checkbox" checked={customization.garlandEnabled !== false} onChange={event => updateSetting('garlandEnabled',event.target.checked)} /><span><strong>Guirlanda luminosa</strong><small>Exibe decoração no cabeçalho e rodapé.</small></span></label>
<label className="seasonal-color-field"><span className="seasonal-color-label">Cor da luz</span><input type="color" value={customization.garlandColor || '#E3B65C'} onChange={event => updateSetting('garlandColor',event.target.value)} /></label>
<h4>Imagem Hero</h4>
<label className="seasonal-setting-field"><span>Enviar imagem para o Cloudinary (PNG, JPG, WebP ou AVIF — até 5 MB)</span><input type="file" accept="image/png,image/jpeg,image/webp,image/avif" onChange={event => setHeroFile(event.target.files?.[0] || null)} /></label>
{heroFile && <p className="seasonal-admin-help">Arquivo selecionado: {heroFile.name}. O upload será feito ao salvar e publicar.</p>}
<label className="seasonal-setting-field"><span>Ou informe uma URL HTTPS</span><input type="url" value={customization.hero?.imageUrl || ''} onChange={event => { setHeroFile(null); updateSetting('hero',{...(customization.hero||{}),imageUrl:event.target.value}); }} placeholder="https://..." /></label>
<label className="seasonal-setting-field"><span>Texto alternativo</span><input value={customization.hero?.alt || ''} onChange={event => updateSetting('hero',{...(customization.hero||{}),alt:event.target.value})} /></label>
<div className="seasonal-crop-actions"><button type="button" className="button button-light" onClick={() => { setCropEditorError(''); setCropEditorOpen(true); }} disabled={!heroFile && !/^https:\/\//i.test(customization.hero?.imageUrl || '')}>Abrir editor de imagem</button><small>Recorte 16:9 com arrastar, zoom e prévia antes de publicar.</small></div><label className="seasonal-setting-field"><span>Enquadramento de exibição</span><select value={customization.hero?.fit || 'cover'} onChange={event => updateSetting('hero',{...(customization.hero||{}),fit:event.target.value})}><option value="cover">Preencher container</option><option value="contain">Mostrar imagem inteira</option></select></label><label className="seasonal-setting-field"><span>Posição horizontal: {customization.hero?.positionX ?? 50}%</span><input type="range" min="0" max="100" value={customization.hero?.positionX ?? 50} onChange={event=>updateSetting('hero',{...(customization.hero||{}),positionX:Number(event.target.value)})}/><small>0% esquerda · 50% centro · 100% direita</small></label>
<label className="seasonal-setting-field"><span>Posição vertical: {customization.hero?.positionY ?? 50}%</span><input type="range" min="0" max="100" value={customization.hero?.positionY ?? 50} onChange={event=>updateSetting('hero',{...(customization.hero||{}),positionY:Number(event.target.value)})}/><small>0% topo · 50% centro · 100% baixo</small></label>
{(heroFile || (customization.hero?.imageUrl && /^https:\/\//i.test(customization.hero.imageUrl))) && (
  <div className="seasonal-hero-live-preview">
    <div className="seasonal-hero-live-preview-heading"><strong>Prévia do Hero em tempo real</strong><span>Desktop · proporção 16:9</span></div>
    <div className="seasonal-hero-live-preview-frame" style={{aspectRatio:'16 / 9'}}>
      <img
        src={heroFile ? heroPreviewUrl : customization.hero.imageUrl}
        alt={customization.hero.alt || 'Prévia da imagem do Hero'}
        style={{
          width:'100%',height:'100%',display:'block',
          objectFit:customization.hero?.fit || 'cover',
          objectPosition:`${customization.hero?.positionX ?? 50}% ${customization.hero?.positionY ?? 50}%`
        }}
      />
    </div>
    <small>A imagem acima acompanha imediatamente os controles de enquadramento e posição. Nada é publicado até clicar em Salvar e publicar.</small>
  </div>
)}
<h4>Rodapé</h4>{['background','text','highlight'].map((key,i)=><label className="seasonal-color-field" key={key}><span className="seasonal-color-label">{['Fundo','Texto','Destaque'][i]}</span><input type="color" value={customization.footer?.[key] || ['#14301F','#FFF4E0','#E3B65C'][i]} onChange={event=>updateSetting('footer',{...(customization.footer||{}),[key]:event.target.value})}/></label>)}
</div>{cropEditorOpen && (heroPreviewUrl || customization.hero?.imageUrl) && <Suspense fallback={<p className="seasonal-admin-help">Carregando editor de imagem...</p>}><HeroCropEditor image={heroPreviewUrl || customization.hero.imageUrl} onCancel={() => setCropEditorOpen(false)} onApply={file => { setHeroFile(file); setCropEditorOpen(false); setNotice('Recorte aplicado à prévia. Publique para enviar a versão final ao Cloudinary.'); }} onError={setCropEditorError}/></Suspense>}{cropEditorError && <p className="form-error" role="alert">{cropEditorError}</p>}<div className="seasonal-admin-actions">
            <button type="button" className="button button-light" onClick={() => { setTheme('forest-red'); setCustomization(DEFAULTS); }}><RotateCcw size={15} /> Restaurar padrão</button>
            <button type="button" className="button button-dark" onClick={saveTheme} disabled={saving}>{saving ? 'Publicando...' : 'Salvar e publicar para todos'}</button>
          </div>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="admin-success" role="status">{notice}</p>}
    </section>
  );
}
