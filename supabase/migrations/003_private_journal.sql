-- Run once in the Supabase SQL Editor before enabling the private journal.
-- A durable job makes Storage deletion retryable across server restarts.
begin;
alter table public.guestbook_entries add column if not exists deletion_pending_at timestamptz;
create table if not exists public.guestbook_deletion_jobs (
  entry_id text primary key,
  paths jsonb not null,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table public.guestbook_deletion_jobs enable row level security;
revoke all on public.guestbook_deletion_jobs from public, anon, authenticated;
grant select on public.guestbook_deletion_jobs to service_role;

create or replace function public.journal_begin_deletion(p_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  job public.guestbook_deletion_jobs%rowtype;
  pictures jsonb;
  paths jsonb;
begin
  if p_id is null or p_id !~ '^[a-zA-Z0-9-]{8,100}$' then
    raise exception 'Invalid entry';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id, 0));
  select * into job from public.guestbook_deletion_jobs where entry_id = p_id;
  if found then
    return jsonb_build_object('paths', job.paths, 'completed', job.completed_at is not null);
  end if;
  select photos into pictures from public.guestbook_entries where id = p_id for update;
  if not found then return null; end if;
  if exists (
    select 1 from jsonb_array_elements(pictures) p
    where coalesce(p->>'storage_path', '') !~ (
      '^' || p_id || '/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9]+[.](jpg|png|webp|gif|avif)$'
    )
  ) then raise exception 'Invalid stored photo path'; end if;
  select coalesce(jsonb_agg(p->>'storage_path'), '[]'::jsonb) into paths
    from jsonb_array_elements(pictures) p;
  insert into public.guestbook_deletion_jobs(entry_id, paths) values (p_id, paths);
  update public.guestbook_entries set deletion_pending_at = now() where id = p_id;
  return jsonb_build_object('paths', paths, 'completed', false);
end;
$$;

create or replace function public.journal_finish_deletion(p_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id, 0));
  if not exists (select 1 from public.guestbook_deletion_jobs where entry_id = p_id) then
    raise exception 'Deletion not started';
  end if;
  delete from public.guestbook_entries where id = p_id and deletion_pending_at is not null;
  update public.guestbook_deletion_jobs set completed_at = coalesce(completed_at, now()), paths = '[]'::jsonb
    where entry_id = p_id;
  return true;
end;
$$;

-- Prevent an old upload receipt from recreating a deleted entry.
create or replace function public.journal_guard_deleted_entry()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.id, 0));
  if exists (select 1 from public.guestbook_deletion_jobs where entry_id = new.id) then
    raise exception 'Entry was deleted';
  end if;
  return new;
end;
$$;
drop trigger if exists journal_guard_deleted_entry on public.guestbook_entries;
create trigger journal_guard_deleted_entry before insert on public.guestbook_entries
  for each row execute function public.journal_guard_deleted_entry();

revoke all on function public.journal_begin_deletion(text) from public, anon, authenticated;
revoke all on function public.journal_finish_deletion(text) from public, anon, authenticated;
revoke all on function public.journal_guard_deleted_entry() from public, anon, authenticated;
grant execute on function public.journal_begin_deletion(text) to service_role;
grant execute on function public.journal_finish_deletion(text) to service_role;
commit;
