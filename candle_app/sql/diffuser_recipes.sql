-- ===================================================
-- Ricette per diffusore / umidificatore
-- Da eseguire UNA volta nel SQL Editor di Neon.
-- ===================================================

create extension if not exists "pgcrypto";

create table if not exists diffuser_recipes (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  name        text not null,
  blend_id    uuid null,
  scents      jsonb not null default '[]'::jsonb,  -- [{ id, name, note_type }]
  water_ml    integer not null default 250,
  intensity   integer not null default 4,          -- gocce ogni 250 ml
  rating      integer not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists idx_diffuser_recipes_user on diffuser_recipes(user_id);
