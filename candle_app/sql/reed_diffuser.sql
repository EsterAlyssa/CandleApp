-- ===================================================
-- Diffusore a bastoncini: nuovo tipo di ricetta + base usata
-- Da eseguire UNA volta nel SQL Editor di Neon.
-- ===================================================
ALTER TABLE recipes DROP CONSTRAINT IF EXISTS recipes_kind_check;
ALTER TABLE recipes ADD CONSTRAINT recipes_kind_check CHECK (kind IN ('diffuser', 'reed', 'perfume'));
ALTER TABLE recipes ADD COLUMN IF NOT EXISTS base_id uuid NULL;
