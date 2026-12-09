begin;
create table public.room_days (
 room_id uuid not null references public.rooms on delete cascade,
 date date not null, title text not null default '' check(length(title)<=100),
 location jsonb, version integer not null default 1, updated_at timestamptz not null default now(), updated_by uuid references auth.users,
 primary key(room_id,date),
 check(location is null or (jsonb_typeof(location)='object' and location ?& array['name','latitude','longitude','timezone'] and jsonb_typeof(location->'name')='string' and length(location->>'name') between 1 and 200 and jsonb_typeof(location->'timezone')='string' and jsonb_typeof(location->'latitude')='number' and jsonb_typeof(location->'longitude')='number' and (location->>'latitude')::numeric between -90 and 90 and (location->>'longitude')::numeric between -180 and 180))
);
create table public.room_day_weather (
 room_id uuid not null, date date not null, location_key text not null,
 data jsonb, fetched_at timestamptz, refresh_started_at timestamptz,
 primary key(room_id,date), foreign key(room_id,date) references public.room_days on delete cascade
);
alter table public.room_days enable row level security;
alter table public.room_day_weather enable row level security;
revoke all on public.room_days,public.room_day_weather from anon,authenticated;
grant select on public.room_days,public.room_day_weather to authenticated;
grant all on public.room_days,public.room_day_weather to service_role;
create policy days_read on public.room_days for select to authenticated using(public.member_role(room_id) is not null);
create policy weather_read on public.room_day_weather for select to authenticated using(public.member_role(room_id) is not null);
insert into public.room_days(room_id,date) select r.id,d::date from public.rooms r cross join lateral generate_series(r.start_date::timestamp,r.end_date::timestamp,interval '1 day') d;
create function public.sync_room_days() returns trigger language plpgsql security definer set search_path=public as $$ begin
 if TG_OP='UPDATE' then
  delete from room_days where room_id=new.id and date not between new.start_date and new.end_date;
 end if;
 insert into room_days(room_id,date) select new.id,d::date from generate_series(new.start_date::timestamp,new.end_date::timestamp,interval '1 day') d on conflict do nothing;
 return new;
end $$;
create function public.guard_room_days() returns trigger language plpgsql security definer set search_path=public as $$ begin
 if exists(select 1 from room_days where room_id=old.id and date not between new.start_date and new.end_date and (title<>'' or location is not null)) then raise exception '範圍外仍有每日主題或目的地，請先清除設定';end if;return new;
end $$;
create trigger guard_room_days before update of start_date,end_date on public.rooms for each row execute function public.guard_room_days();
create trigger sync_room_days after insert or update of start_date,end_date on public.rooms for each row execute function public.sync_room_days();
create function public.save_room_day(target_room uuid,target_date date,payload jsonb,expected_version integer) returns public.room_days language plpgsql security definer set search_path=public as $$
declare result room_days; dest jsonb=nullif(payload->'location','null'::jsonb); begin
 perform 1 from room_members where room_id=target_room and user_id=auth.uid() and role in ('owner','editor') for share;if not found then raise exception '沒有編輯權限';end if;
 perform 1 from rooms where id=target_room and target_date between start_date and end_date for share;if not found then raise exception '日期超出旅途範圍';end if;
 if dest is not null and not exists(select 1 from pg_timezone_names where name=dest->>'timezone') then raise exception '目的地時區不正確';end if;
 update room_days set title=trim(coalesce(payload->>'title','')),location=dest,version=version+1,updated_at=now(),updated_by=auth.uid() where room_id=target_room and date=target_date and version=expected_version returning * into result;
 if not found then raise exception 'CONFLICT: 每日設定已更新，請確認最新版';end if;
 delete from room_day_weather w where w.room_id=target_room and w.date=target_date and (dest is null or w.location_key<>round((dest->>'latitude')::numeric,4)::text||','||round((dest->>'longitude')::numeric,4)::text||','||(dest->>'timezone'));
 return result;
end $$;
-- Lock a refresh for 60 seconds; all online members share this lease and saved snapshot.
create function public.claim_day_weather(target_room uuid,target_date date,expected_location jsonb,cache_key text,force_refresh boolean default false) returns boolean language plpgsql security definer set search_path=public as $$
declare d room_days; w room_day_weather; today date; ttl interval; begin
 select * into d from room_days where room_id=target_room and date=target_date for share;
 if d.location is null or d.location is distinct from expected_location then return false;end if;
 today=(now() at time zone (d.location->>'timezone'))::date;
 if target_date<today or target_date>today+15 then return false;end if;
 ttl=case when force_refresh then interval '1 minute' when target_date<=today+1 then interval '1 hour' else interval '3 hours' end;
 insert into room_day_weather(room_id,date,location_key) values(target_room,target_date,cache_key) on conflict do nothing;
 select * into w from room_day_weather where room_id=target_room and date=target_date for update;
 if w.refresh_started_at>now()-interval '1 minute' then return false;end if;
 if w.location_key=cache_key and w.data is not null and w.fetched_at>now()-ttl then return false;end if;
 update room_day_weather set location_key=cache_key,refresh_started_at=now() where room_id=target_room and date=target_date;return true;
end $$;
create function public.store_day_weather(target_room uuid,target_date date,expected_location jsonb,cache_key text,forecast jsonb) returns void language plpgsql security definer set search_path=public as $$
declare d room_days; begin
 select * into d from room_days where room_id=target_room and date=target_date for share;
 if d.location is null or d.location is distinct from expected_location or target_date<(now() at time zone (d.location->>'timezone'))::date then return;end if;
 insert into room_day_weather(room_id,date,location_key,data,fetched_at) values(target_room,target_date,cache_key,forecast,now()) on conflict(room_id,date) do update set location_key=excluded.location_key,data=excluded.data,fetched_at=excluded.fetched_at,refresh_started_at=null;
end $$;
revoke execute on function public.sync_room_days(),public.guard_room_days(),public.save_room_day(uuid,date,jsonb,integer),public.claim_day_weather(uuid,date,jsonb,text,boolean),public.store_day_weather(uuid,date,jsonb,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_room_day(uuid,date,jsonb,integer) to authenticated;
grant execute on function public.claim_day_weather(uuid,date,jsonb,text,boolean),public.store_day_weather(uuid,date,jsonb,text,jsonb) to service_role;
alter publication supabase_realtime add table public.room_days,public.room_day_weather;
notify pgrst,'reload schema';
commit;
