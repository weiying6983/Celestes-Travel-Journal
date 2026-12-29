-- Keep guestbook data private even if other projects use broad Storage policies.
revoke all on public.guestbook_entries from public, anon, authenticated;
alter table public.guestbook_entries enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
      and tablename = 'guestbook_entries' and policyname = 'guestbook_no_client_access') then
    create policy guestbook_no_client_access on public.guestbook_entries
      as restrictive for all to anon, authenticated using (false) with check (false);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage'
      and tablename = 'objects' and policyname = 'guestbook_private_objects') then
    create policy guestbook_private_objects on storage.objects
      as restrictive for all to anon, authenticated
      using (bucket_id <> 'guestbook-photos') with check (bucket_id <> 'guestbook-photos');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage'
      and tablename = 'buckets' and policyname = 'guestbook_private_bucket') then
    create policy guestbook_private_bucket on storage.buckets
      as restrictive for all to anon, authenticated
      using (id <> 'guestbook-photos') with check (id <> 'guestbook-photos');
  end if;
end $$;
