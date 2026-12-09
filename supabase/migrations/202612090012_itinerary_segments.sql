begin;
-- Keep the original item IDs as segment IDs, so existing links and history remain valid.
alter table public.itinerary_items add column position integer not null default 0;
alter table public.itinerary_items add constraint itinerary_items_id_room_unique unique(id,room_id);
create table public.itinerary_entries (
 id uuid primary key default gen_random_uuid(),
 item_id uuid not null, room_id uuid not null references public.rooms on delete cascade,
 kind text not null check(kind in ('place','transport','note')),
 name text not null check(length(trim(name)) between 1 and 160),
 map_query text not null default '',
 notes text not null default '',
 position integer not null default 0, version integer not null default 1,
 updated_at timestamptz not null default now(), updated_by uuid not null references auth.users,
 deleted_at timestamptz,
 foreign key(item_id,room_id) references public.itinerary_items(id,room_id) on delete cascade
);
create index itinerary_entries_parent_order on public.itinerary_entries(item_id,position,id) where deleted_at is null;
alter table public.itinerary_entries enable row level security;
revoke all on public.itinerary_entries from anon,authenticated;
grant select on public.itinerary_entries to authenticated;
grant all on public.itinerary_entries to service_role;
create policy entries_read on public.itinerary_entries for select to authenticated using(
 public.member_role(room_id) is not null and exists(select 1 from public.itinerary_items s where s.id=item_id and s.room_id=itinerary_entries.room_id and s.deleted_at is null)
);
create function public.segment_time_key(start_at time,end_at time,period text) returns text language sql immutable set search_path=pg_catalog as $$
 select coalesce(case period when '整日' then '-1' when '清晨' then '05:00' when '上午' then '08:00' when '中午' then '12:00' when '下午' then '15:00' when '晚上' then '18:00' when '深夜' then '23:00' end,left(start_at::text,5),left(end_at::text,5),'99:99')
$$;
with ordered as (select id,row_number() over(partition by room_id,date order by public.segment_time_key(start_time,end_time,time_period),id)::integer as rank from public.itinerary_items)
update public.itinerary_items s set position=o.rank from ordered o where s.id=o.id;
-- Archive the original shape, then carry its map and notes to the first child entry.
insert into public.activity_logs(room_id,item_id,actor_id,action,before_data)
select room_id,id,updated_by,'migrate_segment',to_jsonb(s) from public.itinerary_items s where deleted_at is null;
insert into public.itinerary_entries(item_id,room_id,kind,name,map_query,notes,position,updated_at,updated_by)
select id,room_id,case category when '交通' then 'transport' when '其他' then 'note' else 'place' end,case when length(trim(name))=0 then '未命名細項' else name end,location,notes,1,updated_at,updated_by
from public.itinerary_items where deleted_at is null;
update public.itinerary_items set notes='',version=version+1 where deleted_at is null;
-- All mutations lock membership then the room; the room lock serializes child and segment changes.
create function public.lock_itinerary_editor(target_room uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$ begin
 perform 1 from room_members where room_id=target_room and user_id=auth.uid() and role in ('owner','editor') for share;
 if not found then raise exception '沒有編輯權限';end if;
 perform 1 from rooms where id=target_room for update;
 if not found then raise exception '旅途不存在';end if;
end $$;
create or replace function public.save_item(payload jsonb,expected_version integer) returns public.itinerary_items language plpgsql security definer set search_path=public,pg_temp as $$
declare old itinerary_items;result itinerary_items;rid uuid=(payload->>'room_id')::uuid;iid uuid=(payload->>'id')::uuid;next_position integer;begin
 perform lock_itinerary_editor(rid);
 if not exists(select 1 from rooms where id=rid and (payload->>'date')::date between start_date and end_date) then raise exception '日期超出旅途範圍';end if;
 if length(coalesce(payload->>'notes',''))>12000 then raise exception '段落備註過長';end if;
 if coalesce(payload->>'location','')<>'' then raise exception '行程已升級為段落與細項，請重新整理網站後編輯地圖細項';end if;
 select * into old from itinerary_items where id=iid for update;
 if old.id is not null and (old.room_id<>rid or old.version is distinct from expected_version or old.deleted_at is not null) then raise exception 'CONFLICT: 段落已更新或刪除';end if;
 if old.id is null and expected_version is distinct from 0 then raise exception 'CONFLICT: 段落不存在';end if;
 if old.id is null then
  select coalesce(max(position),0)+1 into next_position from itinerary_items where room_id=rid and deleted_at is null;
  insert into itinerary_items(id,room_id,name,date,start_time,end_time,time_period,category,location,notes,position,updated_by)
  values(iid,rid,trim(payload->>'name'),(payload->>'date')::date,nullif(payload->>'start_time','')::time,nullif(payload->>'end_time','')::time,nullif(payload->>'time_period',''),'其他','',coalesce(payload->>'notes',''),next_position,auth.uid()) returning * into result;
 else
  update itinerary_items set position=case when date<>(payload->>'date')::date then (select coalesce(max(s.position),0)+1 from itinerary_items s where s.room_id=rid) else position end,name=trim(payload->>'name'),date=(payload->>'date')::date,start_time=nullif(payload->>'start_time','')::time,end_time=nullif(payload->>'end_time','')::time,time_period=nullif(payload->>'time_period',''),location='',notes=coalesce(payload->>'notes',''),version=version+1,updated_at=now(),updated_by=auth.uid() where id=iid returning * into result;
 end if;
 insert into activity_logs(room_id,item_id,actor_id,action,before_data,after_data) values(rid,iid,auth.uid(),'segment_save',case when old.id is not null then to_jsonb(old) end,to_jsonb(result));return result;
end $$;
create or replace function public.delete_item(item_id uuid,expected_version integer) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare old itinerary_items;children jsonb;begin
 select * into old from itinerary_items where id=item_id;
 perform lock_itinerary_editor(old.room_id);
 select * into old from itinerary_items where id=item_id for update;
 if old.id is null or old.deleted_at is not null or old.version is distinct from expected_version then raise exception 'CONFLICT: 段落已更新或刪除';end if;
 select coalesce(jsonb_agg(to_jsonb(e)),'[]') into children from itinerary_entries e where e.item_id=old.id and e.deleted_at is null;
 update itinerary_entries set deleted_at=now(),updated_at=now(),updated_by=auth.uid(),version=version+1 where itinerary_entries.item_id=old.id and deleted_at is null;
 update itinerary_items set deleted_at=now(),updated_at=now(),updated_by=auth.uid(),version=version+1 where id=old.id;
 insert into activity_logs(room_id,item_id,actor_id,action,before_data) values(old.room_id,old.id,auth.uid(),'segment_delete',jsonb_build_object('segment',to_jsonb(old),'entries',children));
end $$;
create function public.save_itinerary_entry(payload jsonb,expected_version integer,expected_parent_version integer) returns public.itinerary_entries language plpgsql security definer set search_path=public,pg_temp as $$
declare parent itinerary_items;old itinerary_entries;result itinerary_entries;rid uuid=(payload->>'room_id')::uuid;sid uuid=(payload->>'item_id')::uuid;eid uuid=(payload->>'id')::uuid;rank integer;begin
 perform lock_itinerary_editor(rid);
 select * into parent from itinerary_items where id=sid and room_id=rid for update;
 if parent.id is null or parent.deleted_at is not null or parent.version is distinct from expected_parent_version then raise exception 'CONFLICT: 段落已更新或刪除';end if;
 select * into old from itinerary_entries where id=eid for update;
 if old.id is not null and (old.item_id<>sid or old.room_id<>rid or old.deleted_at is not null or old.version is distinct from expected_version) then raise exception 'CONFLICT: 細項已更新、移動或刪除';end if;
 if old.id is null and expected_version is distinct from 0 then raise exception 'CONFLICT: 細項不存在';end if;
 -- Legacy text was unbounded; retain it intact, but bound new or changed content.
 if length(coalesce(payload->>'map_query',''))>500 and (old.id is null or old.map_query is distinct from payload->>'map_query') then raise exception '地圖搜尋地點最多 500 字';end if;
 if length(coalesce(payload->>'notes',''))>12000 and (old.id is null or old.notes is distinct from payload->>'notes') then raise exception '補充內容最多 12000 字';end if;
 if old.id is null then
  select coalesce(max(position),0)+1 into rank from itinerary_entries where item_id=sid and deleted_at is null;
  insert into itinerary_entries(id,item_id,room_id,kind,name,map_query,notes,position,updated_by) values(eid,sid,rid,payload->>'kind',trim(payload->>'name'),coalesce(payload->>'map_query',''),coalesce(payload->>'notes',''),rank,auth.uid()) returning * into result;
 else
  update itinerary_entries set kind=payload->>'kind',name=trim(payload->>'name'),map_query=coalesce(payload->>'map_query',''),notes=coalesce(payload->>'notes',''),version=version+1,updated_at=now(),updated_by=auth.uid() where id=eid returning * into result;
 end if;
 update itinerary_items set version=version+1,updated_at=now(),updated_by=auth.uid() where id=sid;
 insert into activity_logs(room_id,item_id,actor_id,action,before_data,after_data) values(rid,sid,auth.uid(),'entry_save',case when old.id is not null then to_jsonb(old) end,to_jsonb(result));return result;
end $$;
create function public.delete_itinerary_entry(entry_id uuid,expected_version integer,expected_parent_version integer) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare old itinerary_entries;parent itinerary_items;begin
 select * into old from itinerary_entries where id=entry_id;
 perform lock_itinerary_editor(old.room_id);
 select * into old from itinerary_entries where id=entry_id for update;
 select * into parent from itinerary_items where id=old.item_id for update;
 if old.id is null or old.deleted_at is not null or old.version is distinct from expected_version or parent.deleted_at is not null or parent.version is distinct from expected_parent_version then raise exception 'CONFLICT: 細項或段落已更新';end if;
 update itinerary_entries set deleted_at=now(),version=version+1,updated_at=now(),updated_by=auth.uid() where id=entry_id;
 update itinerary_items set version=version+1,updated_at=now(),updated_by=auth.uid() where id=old.item_id;
 insert into activity_logs(room_id,item_id,actor_id,action,before_data) values(old.room_id,old.item_id,auth.uid(),'entry_delete',to_jsonb(old));
end $$;
create function public.move_itinerary_entry(entry_id uuid,target_item uuid,expected_version integer,source_version integer,target_version integer) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare old itinerary_entries;result itinerary_entries;source itinerary_items;target itinerary_items;rank integer;begin
 select * into old from itinerary_entries where id=entry_id;
 perform lock_itinerary_editor(old.room_id);
 perform 1 from itinerary_items where id in (old.item_id,target_item) order by id for update;
 select * into source from itinerary_items where id=old.item_id;
 select * into target from itinerary_items where id=target_item;
 if source.id is null or target.id is null or source.room_id<>target.room_id or source.id=target.id then raise exception '只能移動到同一旅途的其他段落';end if;
 select * into old from itinerary_entries where id=entry_id for update;
 if old.item_id<>source.id or old.deleted_at is not null or old.version is distinct from expected_version or source.deleted_at is not null or target.deleted_at is not null or source.version is distinct from source_version or target.version is distinct from target_version then raise exception 'CONFLICT: 細項或段落已更新';end if;
 select coalesce(max(position),0)+1 into rank from itinerary_entries where item_id=target_item and deleted_at is null;
 update itinerary_entries set item_id=target_item,position=rank,version=version+1,updated_at=now(),updated_by=auth.uid() where id=entry_id returning * into result;
 update itinerary_items set version=version+1,updated_at=now(),updated_by=auth.uid() where id in(source.id,target.id);
 insert into activity_logs(room_id,item_id,actor_id,action,before_data,after_data) values(old.room_id,source.id,auth.uid(),'entry_move',to_jsonb(old),to_jsonb(result));
end $$;
create function public.reorder_itinerary_entry(entry_id uuid,direction integer,expected_version integer,expected_parent_version integer) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare old itinerary_entries;neighbor itinerary_entries;parent itinerary_items;begin
 if direction is null or direction not in(-1,1) then raise exception '排序方向不正確';end if;
 select * into old from itinerary_entries where id=entry_id;
 perform lock_itinerary_editor(old.room_id);
 select * into parent from itinerary_items where id=old.item_id for update;
 select * into old from itinerary_entries where id=entry_id for update;
 if old.id is null or parent.id is null or old.item_id<>parent.id or old.deleted_at is not null or old.version is distinct from expected_version or parent.deleted_at is not null or parent.version is distinct from expected_parent_version then raise exception 'CONFLICT: 細項或段落已更新';end if;
 if direction=1 then select * into neighbor from itinerary_entries where item_id=old.item_id and deleted_at is null and (position,id)>(old.position,old.id) order by position,id limit 1 for update;
 else select * into neighbor from itinerary_entries where item_id=old.item_id and deleted_at is null and (position,id)<(old.position,old.id) order by position desc,id desc limit 1 for update;end if;
 if neighbor.id is null then raise exception '此細項已在最前或最後';end if;
 update itinerary_entries set position=case when id=old.id then neighbor.position else old.position end,version=version+1,updated_at=now(),updated_by=auth.uid() where id in(old.id,neighbor.id);
 update itinerary_items set version=version+1,updated_at=now(),updated_by=auth.uid() where id=old.item_id;
 insert into activity_logs(room_id,item_id,actor_id,action,before_data,after_data) values(old.room_id,old.item_id,auth.uid(),'entry_reorder',jsonb_build_array(to_jsonb(old),to_jsonb(neighbor)),(select jsonb_agg(to_jsonb(e) order by e.position,e.id) from itinerary_entries e where id in(old.id,neighbor.id)));
end $$;
create function public.swap_itinerary_segments(target_item uuid,neighbor_item uuid,expected_version integer,neighbor_version integer) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare old itinerary_items;neighbor itinerary_items;begin
 select * into old from itinerary_items where id=target_item;
 perform lock_itinerary_editor(old.room_id);
 perform 1 from itinerary_items where id in(target_item,neighbor_item) order by id for update;
 select * into old from itinerary_items where id=target_item;
 select * into neighbor from itinerary_items where id=neighbor_item;
 if old.deleted_at is not null or neighbor.id is null or neighbor.deleted_at is not null or old.version is distinct from expected_version or neighbor.version is distinct from neighbor_version then raise exception 'CONFLICT: 段落已更新';end if;
 if old.id=neighbor.id or old.room_id<>neighbor.room_id or old.date<>neighbor.date or segment_time_key(old.start_time,old.end_time,old.time_period)<>segment_time_key(neighbor.start_time,neighbor.end_time,neighbor.time_period) then raise exception '只能調整同一天、同一時間或時段的相鄰段落';end if;
 if exists(select 1 from itinerary_items s where s.room_id=old.room_id and s.date=old.date and s.deleted_at is null and segment_time_key(s.start_time,s.end_time,s.time_period)=segment_time_key(old.start_time,old.end_time,old.time_period) and (s.position,s.id)>least(row(old.position,old.id),row(neighbor.position,neighbor.id)) and (s.position,s.id)<greatest(row(old.position,old.id),row(neighbor.position,neighbor.id))) then raise exception '請依相鄰順序調整段落';end if;
 update itinerary_items set position=case when id=old.id then neighbor.position else old.position end,version=version+1,updated_at=now(),updated_by=auth.uid() where id in(old.id,neighbor.id);
 insert into activity_logs(room_id,item_id,actor_id,action,before_data,after_data) values(old.room_id,old.id,auth.uid(),'segment_reorder',jsonb_build_array(to_jsonb(old),to_jsonb(neighbor)),(select jsonb_agg(to_jsonb(s) order by s.position,s.id) from itinerary_items s where id in(old.id,neighbor.id)));
end $$;
revoke execute on function public.lock_itinerary_editor(uuid),public.save_itinerary_entry(jsonb,integer,integer),public.delete_itinerary_entry(uuid,integer,integer),public.move_itinerary_entry(uuid,uuid,integer,integer,integer),public.reorder_itinerary_entry(uuid,integer,integer,integer),public.swap_itinerary_segments(uuid,uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.save_itinerary_entry(jsonb,integer,integer),public.delete_itinerary_entry(uuid,integer,integer),public.move_itinerary_entry(uuid,uuid,integer,integer,integer),public.reorder_itinerary_entry(uuid,integer,integer,integer),public.swap_itinerary_segments(uuid,uuid,integer,integer) to authenticated;
revoke execute on function public.segment_time_key(time,time,text) from public,anon;
grant execute on function public.segment_time_key(time,time,text) to authenticated;
alter publication supabase_realtime add table public.itinerary_entries;
notify pgrst,'reload schema';
commit;
