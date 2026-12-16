-- ===================================================
-- Tipo di essenza (tech_data.use_type)
--   candle_fragrance -> fragranza per candele (liposolubile)
--   essential_oil    -> olio essenziale puro 100%
--   room             -> essenza per ambiente / idrosolubile (solo umidificatore)
--
-- Da eseguire UNA volta nel SQL Editor di Neon:
-- tutte le essenze già presenti e non ancora classificate
-- diventano "per ambiente / idrosolubile".
-- ===================================================

UPDATE inventory
SET tech_data = COALESCE(tech_data, '{}'::jsonb) || '{"use_type": "room"}'::jsonb
WHERE category = 'scent'
  AND (tech_data IS NULL OR tech_data->>'use_type' IS NULL);

-- Controllo: quante essenze per tipo
SELECT tech_data->>'use_type' AS tipo, COUNT(*) FROM inventory WHERE category = 'scent' GROUP BY 1;
