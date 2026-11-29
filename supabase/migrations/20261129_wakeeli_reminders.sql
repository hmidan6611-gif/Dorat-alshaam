-- «وكيلي»: timed reminders with phone push notifications (standalone site).
-- Applied to the Supabase project "deskhive-office". Every minute pg_cron calls the Edge Function
-- `wakeeli-reminders`, which sends the push for each reminder that is due.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  due_at timestamptz not null,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index reminders_due_idx on public.reminders (due_at) where sent_at is null;
create index reminders_owner_idx on public.reminders (owner);
alter table public.reminders enable row level security;
create policy reminders_select on public.reminders for select to authenticated using (owner = (select auth.uid()));
create policy reminders_insert on public.reminders for insert to authenticated with check (owner = (select auth.uid()));
create policy reminders_delete on public.reminders for delete to authenticated using (owner = (select auth.uid()));

-- one row per browser/phone that allowed notifications
create table public.push_subs (
  endpoint text primary key,
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subs_owner_idx on public.push_subs (owner);
alter table public.push_subs enable row level security;
create policy push_subs_select on public.push_subs for select to authenticated using (owner = (select auth.uid()));
create policy push_subs_delete on public.push_subs for delete to authenticated using (owner = (select auth.uid()));
create policy push_subs_insert on public.push_subs for insert to authenticated with check (owner = (select auth.uid()));
create policy push_subs_update on public.push_subs for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

-- server-only keys (VAPID for web push). RLS on with no policies: only the service role reads it.
create table public.app_keys (k text primary key, v text not null, created_at timestamptz not null default now());
alter table public.app_keys enable row level security;

-- the token the scheduler sends to the function, kept in the vault (generated here, never written anywhere else)
select vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'wakeeli_cron', 'Token pg_cron sends to the wakeeli-reminders function');

create function public.wakeeli_cron_ok(p_token text) returns boolean language sql security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'wakeeli_cron' and decrypted_secret = p_token);
$$;
revoke all on function public.wakeeli_cron_ok(text) from public, anon, authenticated;
grant execute on function public.wakeeli_cron_ok(text) to service_role;

select cron.schedule('wakeeli-reminders', '* * * * *', $cron$
  select net.http_post(
    url := 'https://kurlpqljtslbuqlqymoi.supabase.co/functions/v1/wakeeli-reminders',
    headers := jsonb_build_object('content-type', 'application/json',
      'x-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'wakeeli_cron')),
    body := '{}'::jsonb)
$cron$);
