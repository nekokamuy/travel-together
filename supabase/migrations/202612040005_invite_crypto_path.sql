-- Resolve pgcrypto from its actual installed schema (Supabase usually uses extensions).
-- Do not move the extension or modify room data, memberships, or function grants.
begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
do $$
declare crypto_schema text;
begin
 select n.nspname into crypto_schema
 from pg_catalog.pg_extension e
 join pg_catalog.pg_namespace n on n.oid=e.extnamespace
 where e.extname='pgcrypto';
 if crypto_schema is null then raise exception 'pgcrypto extension is not installed'; end if;
 -- pg_temp last prevents temporary tables from shadowing the room tables.
 execute pg_catalog.format(
  'alter function public.create_invite(uuid,text,integer) set search_path to pg_catalog, public, %I, pg_temp',crypto_schema);
 execute pg_catalog.format(
  'alter function public.join_room(text,text) set search_path to pg_catalog, public, %I, pg_temp',crypto_schema);
end $$;
commit;
