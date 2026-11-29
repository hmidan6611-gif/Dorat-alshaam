-- «وكيلي»: documents vault. Files sit in a private Storage bucket under <user id>/..., one row per document
-- with its kind and expiry date; the app adds reminders 30 and 7 days before a document expires.
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  kind text not null default 'other' check (kind in ('passport', 'civil_id', 'license', 'contract', 'receipt', 'insurance', 'other')),
  expires_on date,
  path text not null,
  mime text not null default '',
  size_bytes integer not null default 0,
  created_at timestamptz not null default now()
);
create index documents_owner_idx on public.documents (owner, expires_on);
alter table public.documents enable row level security;
create policy documents_select on public.documents for select to authenticated using (owner = (select auth.uid()));
create policy documents_insert on public.documents for insert to authenticated with check (owner = (select auth.uid()) and starts_with(path, (select auth.uid())::text || '/'));
create policy documents_update on public.documents for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy documents_delete on public.documents for delete to authenticated using (owner = (select auth.uid()));

-- private bucket: images and PDFs up to 10 MB, each user only inside their own folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wakeeli-docs', 'wakeeli-docs', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;
create policy wakeeli_docs_select on storage.objects for select to authenticated
  using (bucket_id = 'wakeeli-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy wakeeli_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'wakeeli-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy wakeeli_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'wakeeli-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
