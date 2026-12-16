-- ===================================================
-- Ricette olfattive non-candela: diffusore e (in futuro) profumi
-- Stessa piramide olfattiva delle candele, cambia la base:
--   diffuser -> acqua, base_ml = ml del serbatoio,
--               level = gocce ogni 250 ml (3 leggera, 4 media, 5 intensa)
--   perfume  -> alcol, base_ml = ml del flacone,
--               level = % di concentrazione (4 EdC, 10 EdT, 18 EdP, 25 Parfum)
--
-- Da eseguire UNA volta nel SQL Editor di Neon.
-- ===================================================

create extension if not exists "pgcrypto";

create table if not exists recipes (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  kind        text not null check (kind in ('diffuser', 'perfume')),
  name        text not null,
  blend_id    uuid null,
  scents      jsonb not null default '[]'::jsonb,  -- [{ id, name, note_type }]
  base_ml     numeric not null default 250,
  level       numeric not null default 4,
  rating      integer not null default 0,
  notes       text null,
  created_at  timestamptz not null default now()
);

create index if not exists idx_recipes_user_kind on recipes(user_id, kind);
