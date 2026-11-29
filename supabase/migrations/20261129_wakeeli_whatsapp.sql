-- «وكيلي» on WhatsApp through Twilio. One linked phone per user; the link is made by sending a
-- one-time code from WhatsApp. Messages from WhatsApp that change the app (tasks, expenses) wait in
-- data/users/<id>/inbox/* (table docs) until the app is opened, which applies and deletes them.
create table public.wa_links (
  owner uuid primary key references auth.users(id) on delete cascade,
  phone text unique,                       -- E.164 without "whatsapp:", set once verified
  pending_phone text,
  code text,
  code_expires timestamptz,
  remind boolean not null default true,    -- also send timed reminders on WhatsApp
  last_inbound timestamptz,                -- WhatsApp allows free-form replies for 24h after this
  history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.wa_links enable row level security;
create policy wa_links_select on public.wa_links for select to authenticated using (owner = (select auth.uid()));
-- writes go through office-api / the webhook (service role); the page only reads its own row
