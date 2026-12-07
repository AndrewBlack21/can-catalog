-- Persist custom global visual settings for the public catalog.
alter table public.site_seasonal_settings
  add column if not exists customization jsonb not null default '{
    "colors": {
      "pageBackground": "#fffcf6",
      "surface": "#f5ebdd",
      "text": "#29251f",
      "mutedText": "#756c62",
      "primary": "#23462f",
      "secondary": "#b74a42",
      "buttonBackground": "#23462f",
      "buttonText": "#ffffff",
      "highlightBackground": "#f0d8d4",
      "highlightText": "#23462f",
      "border": "#e7d8c9"
    },
    "decoration": "snow",
    "snowEnabled": true,
    "glowEnabled": true,
    "heroImageUrl": ""
  }'::jsonb;

comment on column public.site_seasonal_settings.customization is
'Global public catalog theme customization: color roles, decorative effect, snow/glow toggles, and optional hero background image URL.';