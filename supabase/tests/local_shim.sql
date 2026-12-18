-- =============================================================================
-- KUN FOR LOKAL TESTING uten Supabase CLI/Docker.
-- Etterligner de delene av Supabase (auth/storage/roller) som migrasjonene bruker.
-- Skal ALDRI kjøres mot et ekte Supabase-prosjekt.
-- =============================================================================
-- Sperre: stopp hvis dette er et ekte Supabase-prosjekt (der finnes rollen supabase_admin).
-- Filen endrer og sletter testdata og skal bare kjøres av tests/run_local.sh mot en midlertidig database.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    raise exception 'STOPP: dette ser ut som en ekte Supabase-database. Testfilene skal bare kjøres lokalt (supabase/tests/run_local.sh).';
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key,
  email text,
  raw_app_meta_data jsonb default '{}'::jsonb,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid
);
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;

grant usage on schema public, auth, storage to authenticated, anon;
alter default privileges in schema public grant all on tables to authenticated, anon, service_role;
alter default privileges in schema public grant all on functions to authenticated, anon, service_role;
grant all on storage.objects to authenticated;
grant execute on function auth.uid() to authenticated, anon;
