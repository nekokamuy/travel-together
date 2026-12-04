begin;
alter table public.rooms add column theme text not null default 'forest' check(theme in ('forest','ocean','sunset','rose','lavender','slate'));
drop function public.create_room(text,date,date,text,text);
drop function public.update_room(uuid,text,date,date);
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
alter publication supabase_realtime add table public.rooms;
commit;
