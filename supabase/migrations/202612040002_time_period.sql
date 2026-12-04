-- Apply after the initial migration. Existing precise and unscheduled items remain valid.
alter table public.itinerary_items add column time_period text;
alter table public.itinerary_items add constraint valid_time_period check (time_period is null or time_period in ('清晨','上午','中午','下午','晚上','深夜'));
alter table public.itinerary_items add constraint exclusive_time_mode check (time_period is null or (start_time is null and end_time is null));
create or replace function public.save_item(payload jsonb, expected_version integer) returns public.itinerary_items language plpgsql security definer set search_path=public as $$ declare old itinerary_items; result itinerary_items; r rooms; rid uuid=(payload->>'room_id')::uuid; iid uuid=(payload->>'id')::uuid; begin
-- Lock membership so removal and writes serialize.
perform 1 from room_members where room_id=rid and user_id=auth.uid() and role in ('owner','editor') for share; if not found then raise exception '沒有編輯權限'; end if;
select * into r from rooms where id=rid for share;
if (payload->>'date')::date not between r.start_date and r.end_date then raise exception '日期超出旅程範圍'; end if;
select * into old from itinerary_items where id=iid for update;
if old.id is not null and (old.room_id<>rid or old.version<>expected_version or old.deleted_at is not null) then raise exception 'CONFLICT: 行程已更新或刪除'; end if;
if old.id is null and expected_version<>0 then raise exception 'CONFLICT: 行程不存在'; end if;
if old.id is null then
insert into itinerary_items(id,room_id,name,date,start_time,end_time,category,location,notes,time_period,updated_by) values(iid,rid,payload->>'name',(payload->>'date')::date,nullif(payload->>'start_time','')::time,nullif(payload->>'end_time','')::time,payload->>'category',coalesce(payload->>'location',''),coalesce(payload->>'notes',''),nullif(payload->>'time_period',''),auth.uid()) returning * into result;
else
update itinerary_items set name=payload->>'name',date=(payload->>'date')::date,start_time=nullif(payload->>'start_time','')::time,end_time=nullif(payload->>'end_time','')::time,category=payload->>'category',location=coalesce(payload->>'location',''),notes=coalesce(payload->>'notes',''),time_period=nullif(payload->>'time_period',''),version=version+1,updated_at=now(),updated_by=auth.uid() where id=iid returning * into result;
end if;
insert into activity_logs(room_id,item_id,actor_id,action,before_data,after_data) values(rid,iid,auth.uid(),'save',case when old.id is not null then to_jsonb(old) end,to_jsonb(result));return result; end $$;
