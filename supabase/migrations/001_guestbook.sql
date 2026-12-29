-- Run once in the Supabase SQL Editor.
create table if not exists public.guestbook_entries (
  id text primary key check (char_length(id) between 8 and 100),
  created_at timestamptz not null default now(),
  note text not null default '' check (char_length(note) <= 650),
  photos jsonb not null default '[]'::jsonb check (jsonb_typeof(photos) = 'array'),
  stamps jsonb not null default '[]'::jsonb check (jsonb_typeof(stamps) = 'array')
);
alter table public.guestbook_entries enable row level security;
revoke all on public.guestbook_entries from anon, authenticated;
grant select, insert on public.guestbook_entries to service_role;

-- The server signs uploads to this private bucket. No public read policy is added.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guestbook-photos', 'guestbook-photos', false, 20971520,
  array['image/jpeg','image/png','image/webp','image/gif','image/avif'])
on conflict (id) do nothing;
