-- «وكيلي»: family sharing. A family has members (joined with an invite code) and shared items:
-- a shopping list (kind 'shop') and shared expenses (kind 'expense'). Each member sees and edits the
-- family's items from their own account; nobody outside the family can read them.
create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  owner uuid not null references auth.users(id) on delete cascade,
  invite_code text not null unique,
  created_at timestamptz not null default now()
);
create table public.family_members (
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default '' check (char_length(name) <= 40),
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);
create index family_members_user_idx on public.family_members (user_id);
create table public.family_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  kind text not null check (kind in ('shop', 'expense')),
  text text not null check (char_length(text) between 1 and 120),
  amount numeric(12,3) check (amount is null or amount >= 0),
  done boolean not null default false,
  by_user uuid not null default auth.uid() references auth.users(id) on delete cascade,
  by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index family_items_family_idx on public.family_items (family_id, kind);

create function public.is_family_member(p_family uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.family_members where family_id = p_family and user_id = auth.uid());
$$;
revoke all on function public.is_family_member(uuid) from public, anon;
grant execute on function public.is_family_member(uuid) to authenticated;

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_items enable row level security;
create policy families_select on public.families for select to authenticated using (public.is_family_member(id));
create policy families_update on public.families for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy families_delete on public.families for delete to authenticated using (owner = (select auth.uid()));
create policy members_select on public.family_members for select to authenticated using (public.is_family_member(family_id));
-- leave the family yourself, or the owner removes someone
create policy members_delete on public.family_members for delete to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.families f where f.id = family_id and f.owner = (select auth.uid())));
create policy items_select on public.family_items for select to authenticated using (public.is_family_member(family_id));
create policy items_insert on public.family_items for insert to authenticated with check (public.is_family_member(family_id) and by_user = (select auth.uid()));
create policy items_update on public.family_items for update to authenticated using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
create policy items_delete on public.family_items for delete to authenticated using (public.is_family_member(family_id));

-- create and join go through these functions, so membership is only ever added with a valid code
create function public.create_family(p_name text, p_my_name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.families (name, owner, invite_code) values (left(trim(p_name), 60), auth.uid(), upper(encode(extensions.gen_random_bytes(4), 'hex'))) returning id into fid;
  insert into public.family_members (family_id, user_id, name) values (fid, auth.uid(), left(trim(coalesce(p_my_name, '')), 40));
  return fid;
end $$;
create function public.join_family(p_code text, p_my_name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into fid from public.families where invite_code = upper(trim(p_code));
  if fid is null then raise exception 'invalid code'; end if;
  if (select count(*) from public.family_members where family_id = fid) >= 12 then raise exception 'family full'; end if;
  insert into public.family_members (family_id, user_id, name) values (fid, auth.uid(), left(trim(coalesce(p_my_name, '')), 40))
    on conflict (family_id, user_id) do update set name = excluded.name;
  return fid;
end $$;
-- owner makes a new code (the old one stops working)
create function public.new_family_code(p_family uuid) returns text language plpgsql security definer set search_path = '' as $$
declare c text := upper(encode(extensions.gen_random_bytes(4), 'hex'));
begin
  update public.families set invite_code = c where id = p_family and owner = auth.uid();
  if not found then raise exception 'not the owner'; end if;
  return c;
end $$;
revoke all on function public.create_family(text, text), public.join_family(text, text), public.new_family_code(uuid) from public, anon;
grant execute on function public.create_family(text, text), public.join_family(text, text), public.new_family_code(uuid) to authenticated;
