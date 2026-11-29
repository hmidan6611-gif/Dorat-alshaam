-- «ليو» (Leo): the app's internal names move from wakeeli to leo.
-- New private documents bucket leo-docs (the old wakeeli-docs was empty) with the same per-user folder rules,
-- a new cron token and check function, and the every-minute job now calls the leo-reminders function.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('leo-docs', 'leo-docs', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;
create policy leo_docs_select on storage.objects for select to authenticated
  using (bucket_id = 'leo-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy leo_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'leo-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy leo_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'leo-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);

select vault.create_secret(encode(extensions.gen_random_bytes(24), 'hex'), 'leo_cron', 'Token pg_cron sends to the leo-reminders function');

create function public.leo_cron_ok(p_token text) returns boolean language sql security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'leo_cron' and decrypted_secret = p_token);
$$;
revoke all on function public.leo_cron_ok(text) from public, anon, authenticated;
grant execute on function public.leo_cron_ok(text) to service_role;

select cron.unschedule('wakeeli-reminders');
select cron.schedule('leo-reminders', '* * * * *', $cron$
  select net.http_post(
    url := 'https://kurlpqljtslbuqlqymoi.supabase.co/functions/v1/leo-reminders',
    headers := jsonb_build_object('content-type', 'application/json',
      'x-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'leo_cron')),
    body := '{}'::jsonb
  );
$cron$);

-- the old check function and token are only used by the old job
drop function public.wakeeli_cron_ok(text);
delete from vault.secrets where name = 'wakeeli_cron';
