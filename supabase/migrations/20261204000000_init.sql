-- Rizz Rater schema. Applied automatically by the Supabase GitHub integration,
-- or paste into Supabase: Dashboard -> SQL Editor -> New query -> Run.
-- Safe to re-run.

create table if not exists public.users (
  key        text primary key,            -- lowercase username
  display    text not null,               -- username as typed at signup
  salt       text not null,
  hash       text not null,               -- scrypt hash, never the password
  created_at timestamptz not null default now()
);

create table if not exists public.sessions (
  token_hash text primary key,            -- sha256 of the cookie token
  username   text not null,
  expires_at timestamptz not null
);

create table if not exists public.ratings (
  id         bigint generated always as identity primary key,
  username   text not null,
  line       text not null check (char_length(line) <= 200),
  score      int  not null check (score between 0 and 100),
  tier       text not null,
  verdict    text not null,
  created_at timestamptz not null default now()
);

create index if not exists ratings_score_idx    on public.ratings (score);
create index if not exists ratings_username_idx on public.ratings (username, created_at desc);

-- Each user's best line, for the "Top Rizzlers" board.
-- security_invoker = true makes the view obey the RLS on ratings.
create or replace view public.top_rizzlers with (security_invoker = true) as
  select distinct on (username) username, line, score, tier
  from public.ratings
  order by username, score desc, created_at asc;

-- Lock everything down: RLS on with NO policies means the public anon key can read/write nothing.
-- The server uses the service_role key (server-side only), which bypasses RLS.
alter table public.users    enable row level security;
alter table public.sessions enable row level security;
alter table public.ratings  enable row level security;
