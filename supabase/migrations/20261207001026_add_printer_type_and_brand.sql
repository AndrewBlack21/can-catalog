-- Additive printer classification fields for the CAN production settings.
ALTER TABLE public.printers
  ADD COLUMN IF NOT EXISTS printer_type text NOT NULL DEFAULT 'FDM',
  ADD COLUMN IF NOT EXISTS brand text;
