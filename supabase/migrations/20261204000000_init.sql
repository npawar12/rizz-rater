-- Rizz Rater schema. Applied automatically by the Supabase GitHub integration,
-- or paste into Supabase: Dashboard -> SQL Editor -> New query -> Run.
-- Safe to re-run.

create table if not exists public.ratings (
  id         bigint generated always as identity primary key,
  username   text not null check (char_length(username) between 1 and 20),
  line       text not null check (char_length(line) <= 200),
  score      int  not null check (score between 0 and 100),
  tier       text not null,
  verdict    text not null,
  created_at timestamptz not null default now()
);

create index if not exists ratings_score_idx   on public.ratings (score);
create index if not exists ratings_created_idx on public.ratings (created_at desc);

-- Each name's best line, for the "Top Rizzlers" board (names are case-insensitive).
-- security_invoker = true makes the view obey the RLS on ratings.
create or replace view public.top_rizzlers with (security_invoker = true) as
  select distinct on (lower(username)) username, line, score, tier
  from public.ratings
  order by lower(username), score desc, created_at asc;

-- Lock it down: RLS on with NO policies means the public anon key can read/write nothing.
-- The server uses the service_role / secret key (server-side only), which bypasses RLS.
alter table public.ratings enable row level security;
