-- Repair installations where 007/008 were absent or incomplete. Safe to rerun.
begin;
alter table public.rooms add column if not exists theme text default 'forest';
update public.rooms set theme='forest' where theme is null;
alter table public.rooms alter column theme set default 'forest';
alter table public.rooms alter column theme set not null;
-- Replace only check constraints dedicated to the theme column; preserve other checks.
do $$
declare entry record; theme_att smallint;
begin
 select attnum into theme_att from pg_catalog.pg_attribute where attrelid='public.rooms'::regclass and attname='theme' and not attisdropped;
 for entry in select conname from pg_catalog.pg_constraint where conrelid='public.rooms'::regclass and contype='c' and conkey=array[theme_att]::smallint[] loop
  execute pg_catalog.format('alter table public.rooms drop constraint %I',entry.conname);
 end loop;
end $$;
alter table public.rooms add constraint rooms_theme_check check(theme in ('forest','ocean','sunset','rose','lavender','slate') or theme ~* '^#[0-9a-f]{6}$');
-- Remove only obsolete signatures, so RPC lookup has no ambiguous overloads.
drop function if exists public.create_room(text,date,date,text,text);
drop function if exists public.update_room(uuid,text,date,date);
create or replace function public.create_room(trip_name text, first_date date, last_date date, trip_timezone text, display_name text, trip_theme text default 'forest') returns public.rooms language plpgsql security definer set search_path=public as $$ declare r rooms; begin
if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null and email is not null and coalesce(is_anonymous,false)=false) then raise exception '請先註冊或登入 Email 帳號'; end if;
if not exists(select 1 from pg_timezone_names where name=trip_timezone) then raise exception '無效時區'; end if;
insert into profiles values(auth.uid(),display_name) on conflict(id) do update set nickname=excluded.nickname;
insert into rooms(name,start_date,end_date,timezone,owner_id,theme) values(trip_name,first_date,last_date,trip_timezone,auth.uid(),trip_theme) returning * into r;
insert into room_members values(r.id,auth.uid(),display_name,'owner'); return r; end $$;

create or replace function public.update_room(target_room uuid,trip_name text,first_date date,last_date date, trip_theme text default null) returns public.rooms language plpgsql security definer set search_path=public as $$ declare r rooms; begin
perform require_owner(target_room);perform 1 from rooms where id=target_room for update;
if exists(select 1 from itinerary_items where room_id=target_room and deleted_at is null and date not between first_date and last_date) then raise exception '範圍外仍有行程，請先移動或刪除';end if;
update rooms set name=trip_name,start_date=first_date,end_date=last_date,theme=coalesce(trip_theme,theme) where id=target_room returning * into r;return r;end $$;

revoke execute on function public.create_room(text,date,date,text,text,text),public.update_room(uuid,text,date,date,text) from public,anon;
grant execute on function public.create_room(text,date,date,text,text,text),public.update_room(uuid,text,date,date,text) to authenticated;

do $$ begin
 if exists(select 1 from pg_catalog.pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_catalog.pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='rooms') then
  alter publication supabase_realtime add table public.rooms;
 end if;
end $$;
notify pgrst, 'reload schema';
commit;
-- Confirmation: expect both function columns and theme_constraint to be non-null.
select to_regprocedure('public.create_room(text,date,date,text,text,text)') as create_room_function,
 to_regprocedure('public.update_room(uuid,text,date,date,text)') as update_room_function,
 (select conname from pg_catalog.pg_constraint where conrelid='public.rooms'::regclass and conname='rooms_theme_check') as theme_constraint;
