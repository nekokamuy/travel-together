create extension if not exists pgcrypto;
create table public.profiles (id uuid primary key references auth.users on delete cascade, nickname text not null check(length(nickname) between 1 and 40));
create table public.rooms (id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 1 and 100), start_date date not null, end_date date not null, timezone text not null default 'Asia/Tokyo', owner_id uuid not null references auth.users, check(end_date>=start_date and end_date-start_date<365));
create table public.room_members (room_id uuid references public.rooms on delete cascade, user_id uuid references auth.users on delete cascade, nickname text not null check(length(nickname) between 1 and 40), role text not null check(role in ('owner','editor','viewer')), primary key(room_id,user_id));
create table public.room_invites (id uuid primary key default gen_random_uuid(), room_id uuid not null references public.rooms on delete cascade, token_hash text not null unique, role text not null check(role in ('editor','viewer')), expires_at timestamptz not null, disabled boolean not null default false);
create table public.itinerary_items (id uuid primary key, room_id uuid not null references public.rooms on delete cascade, name text not null check(length(name) between 1 and 160), date date not null, start_time time, end_time time, category text not null check(category in ('景點','餐飲','交通','住宿','其他')), location text not null default '', notes text not null default '', version integer not null default 1, updated_at timestamptz not null default now(), updated_by uuid not null references auth.users, deleted_at timestamptz, check(end_time is null or start_time is null or end_time>=start_time));
create table public.activity_logs (id bigint generated always as identity primary key, room_id uuid not null references public.rooms on delete cascade, item_id uuid, actor_id uuid not null, action text not null, before_data jsonb, after_data jsonb, created_at timestamptz not null default now());
create index on public.itinerary_items(room_id,date);
create function public.member_role(r uuid) returns text language sql stable security definer set search_path=public as $$ select role from room_members where room_id=r and user_id=auth.uid() $$;
create function public.require_owner(r uuid) returns void language plpgsql security definer set search_path=public as $$ begin if member_role(r) is distinct from 'owner' then raise exception '僅房主可以操作'; end if; end $$;
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_invites enable row level security;
alter table public.itinerary_items enable row level security;
alter table public.activity_logs enable row level security;
create policy profile_self on public.profiles for select to authenticated using(id=auth.uid());
create policy rooms_read on public.rooms for select to authenticated using(member_role(id) is not null);
create policy members_read on public.room_members for select to authenticated using(member_role(room_id) is not null);
create policy items_read on public.itinerary_items for select to authenticated using(member_role(room_id) is not null);
create policy logs_read on public.activity_logs for select to authenticated using(member_role(room_id)='owner');
-- All mutations use checked RPCs. No client INSERT/UPDATE/DELETE policies.
create function public.create_room(trip_name text, first_date date, last_date date, trip_timezone text, display_name text) returns public.rooms language plpgsql security definer set search_path=public as $$ declare r rooms; begin
if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null and email is not null) then raise exception '請先驗證 Email'; end if;
if not exists(select 1 from pg_timezone_names where name=trip_timezone) then raise exception '無效時區'; end if;
insert into profiles values(auth.uid(),display_name) on conflict(id) do update set nickname=excluded.nickname;
insert into rooms(name,start_date,end_date,timezone,owner_id) values(trip_name,first_date,last_date,trip_timezone,auth.uid()) returning * into r;
insert into room_members values(r.id,auth.uid(),display_name,'owner'); return r; end $$;
create function public.create_invite(target_room uuid, invite_role text default 'viewer', expires_hours integer default 24) returns text language plpgsql security definer set search_path=public as $$ declare token text; begin
perform require_owner(target_room); perform 1 from rooms where id=target_room for update;
if invite_role not in ('viewer','editor') or expires_hours not between 1 and 720 then raise exception '無效邀請設定'; end if;
update room_invites set disabled=true where room_id=target_room;
token=encode(gen_random_bytes(18),'hex'); insert into room_invites(room_id,token_hash,role,expires_at) values(target_room,encode(sha256(convert_to(token,'UTF8')),'hex'),invite_role,now()+make_interval(hours=>expires_hours)); return token; end $$;
create function public.join_room(invite_token text, display_name text) returns public.rooms language plpgsql security definer set search_path=public as $$ declare inv room_invites; r rooms; begin
if auth.uid() is null then raise exception '請先登入或啟用訪客身分'; end if;
select * into inv from room_invites where token_hash=encode(sha256(convert_to(invite_token,'UTF8')),'hex') for update;
if inv.id is null or inv.disabled or inv.expires_at<=now() then raise exception '邀請無效、已停用或已過期'; end if;
insert into profiles values(auth.uid(),display_name) on conflict(id) do update set nickname=excluded.nickname;
insert into room_members values(inv.room_id,auth.uid(),display_name,inv.role) on conflict(room_id,user_id) do nothing;
select * into r from rooms where id=inv.room_id; return r; end $$;
create function public.save_item(payload jsonb, expected_version integer) returns public.itinerary_items language plpgsql security definer set search_path=public as $$ declare old itinerary_items; result itinerary_items; r rooms; rid uuid=(payload->>'room_id')::uuid; iid uuid=(payload->>'id')::uuid; begin
-- Lock membership so removal and writes serialize.
perform 1 from room_members where room_id=rid and user_id=auth.uid() and role in ('owner','editor') for share; if not found then raise exception '沒有編輯權限'; end if;
select * into r from rooms where id=rid for share;
if (payload->>'date')::date not between r.start_date and r.end_date then raise exception '日期超出旅程範圍'; end if;
select * into old from itinerary_items where id=iid for update;
if old.id is not null and (old.room_id<>rid or old.version<>expected_version or old.deleted_at is not null) then raise exception 'CONFLICT: 行程已更新或刪除'; end if;
if old.id is null and expected_version<>0 then raise exception 'CONFLICT: 行程不存在'; end if;
if old.id is null then
insert into itinerary_items(id,room_id,name,date,start_time,end_time,category,location,notes,updated_by) values(iid,rid,payload->>'name',(payload->>'date')::date,nullif(payload->>'start_time','')::time,nullif(payload->>'end_time','')::time,payload->>'category',coalesce(payload->>'location',''),coalesce(payload->>'notes',''),auth.uid()) returning * into result;
else
update itinerary_items set name=payload->>'name',date=(payload->>'date')::date,start_time=nullif(payload->>'start_time','')::time,end_time=nullif(payload->>'end_time','')::time,category=payload->>'category',location=coalesce(payload->>'location',''),notes=coalesce(payload->>'notes',''),version=version+1,updated_at=now(),updated_by=auth.uid() where id=iid returning * into result;
end if;
insert into activity_logs(room_id,item_id,actor_id,action,before_data,after_data) values(rid,iid,auth.uid(),'save',case when old.id is not null then to_jsonb(old) end,to_jsonb(result));return result; end $$;
create function public.delete_item(item_id uuid, expected_version integer) returns void language plpgsql security definer set search_path=public as $$ declare old itinerary_items; begin
select * into old from itinerary_items where id=item_id for update;
perform 1 from room_members where room_id=old.room_id and user_id=auth.uid() and role in ('owner','editor') for share;
if not found then raise exception '沒有編輯權限'; end if;
if old.version<>expected_version or old.deleted_at is not null then raise exception 'CONFLICT: 行程已更新'; end if;
update itinerary_items set deleted_at=now(),updated_at=now(),updated_by=auth.uid(),version=version+1 where id=item_id;
insert into activity_logs(room_id,item_id,actor_id,action,before_data) values(old.room_id,item_id,auth.uid(),'delete',to_jsonb(old));end $$;
create function public.manage_member(target_room uuid,target_user uuid,new_role text) returns void language plpgsql security definer set search_path=public as $$ begin
perform require_owner(target_room);
if (select role from room_members where room_id=target_room and user_id=target_user)='owner' then raise exception '不可更改房主'; end if;
if new_role='remove' then delete from room_members where room_id=target_room and user_id=target_user;
elsif new_role in ('editor','viewer') then update room_members set role=new_role where room_id=target_room and user_id=target_user;
else raise exception '無效角色'; end if;end $$;
create function public.update_room(target_room uuid,trip_name text,first_date date,last_date date) returns public.rooms language plpgsql security definer set search_path=public as $$ declare r rooms; begin
perform require_owner(target_room);perform 1 from rooms where id=target_room for update;
if exists(select 1 from itinerary_items where room_id=target_room and deleted_at is null and date not between first_date and last_date) then raise exception '範圍外仍有行程，請先移動或刪除';end if;
update rooms set name=trip_name,start_date=first_date,end_date=last_date where id=target_room returning * into r;return r;end $$;
create function public.delete_room(target_room uuid) returns void language plpgsql security definer set search_path=public as $$ begin perform require_owner(target_room);delete from rooms where id=target_room;end $$;
revoke all on all tables in schema public from anon,authenticated;
grant select on public.profiles,public.rooms,public.room_members,public.itinerary_items,public.activity_logs to authenticated;
revoke execute on all functions in schema public from public,anon;
grant execute on function public.member_role(uuid),public.create_room(text,date,date,text,text),public.create_invite(uuid,text,integer),public.join_room(text,text),public.save_item(jsonb,integer),public.delete_item(uuid,integer),public.manage_member(uuid,uuid,text),public.update_room(uuid,text,date,date),public.delete_room(uuid) to authenticated;
alter table public.itinerary_items replica identity full;
alter table public.room_members replica identity full;
alter publication supabase_realtime add table public.itinerary_items,public.room_members;
