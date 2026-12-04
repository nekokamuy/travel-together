-- Email accounts only; anonymous guests cannot create rooms.
-- For local testing disable Confirm Email in the Supabase dashboard.
-- Supabase auto-confirms new email accounts in that mode; retain this backend check.
-- Before production enable Confirm Email and retire or reverify test accounts.
create or replace function public.create_room(trip_name text, first_date date, last_date date, trip_timezone text, display_name text) returns public.rooms language plpgsql security definer set search_path=public as $$ declare r rooms; begin
if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null and email is not null and coalesce(is_anonymous,false)=false) then raise exception '請先註冊或登入 Email 帳號'; end if;
if not exists(select 1 from pg_timezone_names where name=trip_timezone) then raise exception '無效時區'; end if;
insert into profiles values(auth.uid(),display_name) on conflict(id) do update set nickname=excluded.nickname;
insert into rooms(name,start_date,end_date,timezone,owner_id) values(trip_name,first_date,last_date,trip_timezone,auth.uid()) returning * into r;
insert into room_members values(r.id,auth.uid(),display_name,'owner'); return r; end $$;
