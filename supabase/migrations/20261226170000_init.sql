-- Appli Français : comptes et progression. Le contenu des leçons vit dans content/*.json.
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  level text not null default 'A1' check (level in ('A1','A2')),
  created_at timestamptz not null default now()
);
create table public.lesson_results (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  lesson_id text not null,
  score int not null check (score >= 0),
  total int not null check (total >= score),
  finished_at timestamptz not null default now()
);
create table public.answers (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  exercise_id text not null,
  rule_id text not null,
  lesson_id text not null,
  correct boolean not null,
  given text not null default '' check (char_length(given) <= 500),
  answered_at timestamptz not null default now()
);
create table public.cards (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  card_id text not null,
  due timestamptz not null,
  fsrs jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, card_id)
);
create index on public.lesson_results (user_id, finished_at desc);
create index on public.answers (user_id, answered_at desc);

alter table public.profiles enable row level security;
alter table public.lesson_results enable row level security;
alter table public.answers enable row level security;
alter table public.cards enable row level security;
create policy "own profile" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own results" on public.lesson_results for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own answers" on public.answers for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own cards" on public.cards for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.profiles, public.lesson_results, public.answers, public.cards from anon;
grant select, insert, update, delete on public.profiles, public.lesson_results, public.answers, public.cards to authenticated;

-- Codes d'invitation : lus uniquement par la fonction « join » (service_role). Seule l'empreinte est stockée.
create table public.invites (
  code_hash text primary key,
  label text not null default '',
  uses int not null default 0,
  max_uses int not null default 10,
  expires_at timestamptz
);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;
grant select, insert, update, delete on public.invites to service_role;

create function public.claim_invite(p_hash text) returns boolean
language sql security invoker set search_path = '' as $$
  with u as (
    update public.invites set uses = uses + 1
    where code_hash = p_hash and uses < max_uses and (expires_at is null or expires_at > now())
    returning 1)
  select exists (select 1 from u);
$$;
create function public.release_invite(p_hash text) returns void
language sql security invoker set search_path = '' as $$
  update public.invites set uses = greatest(uses - 1, 0) where code_hash = p_hash;
$$;
revoke all on function public.claim_invite(text), public.release_invite(text) from public, anon, authenticated;
grant execute on function public.claim_invite(text), public.release_invite(text) to service_role;
