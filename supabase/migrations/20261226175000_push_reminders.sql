create extension if not exists pg_net;
create extension if not exists pg_cron;

create table public.push_subscriptions (
  endpoint text primary key check (char_length(endpoint) < 1000 and endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) < 200),
  auth text not null check (char_length(auth) < 100),
  tz text not null default 'Europe/Paris',
  t1 time not null default '12:30',
  t2 time not null default '19:00',
  sent1 date,
  sent2 date,
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy "own subscriptions" on public.push_subscriptions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated, service_role;

create function public.check_tz() returns trigger language plpgsql set search_path = '' as $$
begin
  perform now() at time zone new.tz;
  return new;
end $$;
create trigger check_tz before insert or update of tz on public.push_subscriptions
  for each row execute function public.check_tz();
revoke all on function public.check_tz() from public, anon, authenticated;

-- Cles d'envoi et secret du planificateur : service_role uniquement.
create table public.app_secrets (name text primary key, value text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
grant select, insert on public.app_secrets to service_role;
insert into public.app_secrets values ('cron', gen_random_uuid()::text || gen_random_uuid()::text);

-- Rappels dus maintenant, marques comme envoyes dans la meme operation (jamais deux fois).
create function public.claim_reminders() returns table (endpoint text, p256dh text, auth text, slot int, done boolean)
language sql security invoker set search_path = '' as $$
  with l as (
    select s.endpoint, s.user_id, s.tz, (now() at time zone s.tz) as n, s.t1, s.t2, s.sent1, s.sent2 from public.push_subscriptions s
  ), d as (
    select l.*, (l.n >= l.n::date + l.t1 and l.n < l.n::date + l.t1 + interval '1 hour' and l.sent1 is distinct from l.n::date) as d1,
                (l.n >= l.n::date + l.t2 and l.n < l.n::date + l.t2 + interval '1 hour' and l.sent2 is distinct from l.n::date) as d2 from l
  ), u as (
    update public.push_subscriptions s
    set sent1 = case when d.d1 then d.n::date else s.sent1 end, sent2 = case when d.d2 then d.n::date else s.sent2 end
    from d where d.endpoint = s.endpoint and (d.d1 or d.d2)
      and s.sent1 is not distinct from d.sent1 and s.sent2 is not distinct from d.sent2
    returning s.endpoint, s.p256dh, s.auth, case when d.d2 then 2 else 1 end as slot,
      exists (select 1 from public.lesson_results r where r.user_id = s.user_id and (r.finished_at at time zone d.tz)::date = d.n::date) as done
  ) select * from u;
$$;
revoke all on function public.claim_reminders() from public, anon, authenticated;
grant execute on function public.claim_reminders() to service_role;

select cron.schedule('rappels-francais', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://pxjrogtneqmsbsghxoep.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select value from public.app_secrets where name = 'cron')),
    body := '{"mode":"send"}'::jsonb)
  where exists (select 1 from public.push_subscriptions);
$$);
