begin;
create table public.trip_documents (
 id uuid primary key default gen_random_uuid(),room_id uuid not null references public.rooms on delete cascade,
 section text not null check(section in ('tickets','stays','checklists','notes','personal')),
 owner_id uuid references auth.users on delete cascade,
 title text not null check(length(trim(title)) between 1 and 100),content jsonb not null default '{}',
 position integer not null default 0,version integer not null default 1,
 updated_at timestamptz not null default now(),updated_by uuid not null references auth.users,deleted_at timestamptz,
 check((section='personal')=(owner_id is not null)),check(jsonb_typeof(content)='object' and octet_length(content::text)<=131072)
);
create index trip_documents_room_section on public.trip_documents(room_id,section,owner_id,position);
alter table public.trip_documents enable row level security;
revoke all on public.trip_documents from anon,authenticated;
grant select on public.trip_documents to authenticated;
grant all on public.trip_documents to service_role;
-- Owners and editors have no exception to the privacy boundary.
-- Deleted rows remain readable by their authorized audience for conflict/realtime handling.
create policy documents_read on public.trip_documents for select to authenticated using(public.member_role(room_id) is not null and (owner_id is null or owner_id=auth.uid()));
create function public.validate_trip_document(kind text,data jsonb) returns void language plpgsql set search_path=public,pg_temp as $$
declare row jsonb;k text;v jsonb;allowed text[];seen text[]='{}';begin
 if jsonb_typeof(data) is distinct from 'object' or octet_length(data::text)>131072 then raise exception '內容格式不正確或過長';end if;
 allowed=case kind when 'tickets' then array['kind','date','time','place','reference','url','notes'] when 'stays' then array['check_in','check_out','arrival_time','departure_time','address','reference','url','instructions','notes'] when 'notes' then array['body','pinned'] else array['mode','items'] end;
 for k,v in select * from jsonb_each(data) loop
  if not k=any(allowed) then raise exception '不支援的內容欄位';end if;
  if k not in ('items','pinned') and (jsonb_typeof(v)<>'string' or length(v#>>'{}')>12000) then raise exception '文字欄位格式不正確或過長';end if;
 end loop;
 if kind in ('checklists','personal') then
  if coalesce(data->>'mode','') not in ('check','bullet') or jsonb_typeof(data->'items') is distinct from 'array' then raise exception '清單格式不正確';end if;
  if jsonb_array_length(data->'items')>200 then raise exception '每份清單最多 200 項';end if;
  for row in select * from jsonb_array_elements(data->'items') loop
   if jsonb_typeof(row)<>'object' or jsonb_typeof(row->'id') is distinct from 'string' or length(row->>'id') not between 1 and 80 or (row->>'id')=any(seen) or jsonb_typeof(row->'text') is distinct from 'string' or length(trim(row->>'text')) not between 1 and 500 or jsonb_typeof(row->'checked') is distinct from 'boolean' then raise exception '清單項目格式不正確';end if;
   seen=array_append(seen,row->>'id');
   if exists(select 1 from jsonb_object_keys(row) f where f not in ('id','text','checked','assignee','due')) then raise exception '不支援的項目欄位';end if;
   if row ? 'assignee' and (jsonb_typeof(row->'assignee')<>'string' or length(row->>'assignee')>40) then raise exception '負責人最多 40 字';end if;
   if row ? 'due' and (jsonb_typeof(row->'due')<>'string' or (row->>'due'<>'' and (row->>'due') !~ '^\d{4}-\d{2}-\d{2}$')) then raise exception '期限格式不正確';end if;
   if coalesce(row->>'due','')<>'' then perform (row->>'due')::date;end if;
  end loop;
 elsif kind='notes' then
  if data ? 'pinned' and jsonb_typeof(data->'pinned')<>'boolean' then raise exception '置頂格式不正確';end if;
 elsif kind='tickets' then
  if coalesce(data->>'kind','') not in ('票券','交通','預約') then raise exception '請選擇有效類型';end if;
 end if;
 foreach k in array array['date','check_in','check_out'] loop
  if coalesce(data->>k,'')<>'' then if data->>k !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '日期格式不正確';end if;perform (data->>k)::date;end if;
 end loop;
 foreach k in array array['time','arrival_time','departure_time'] loop
  if coalesce(data->>k,'')<>'' and data->>k !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception '時間格式不正確';end if;
 end loop;
 if coalesce(data->>'check_in','')<>'' and coalesce(data->>'check_out','')<>'' and data->>'check_out'<data->>'check_in' then raise exception '退房日期不可早於入住日期';end if;
 if coalesce(data->>'url','')<>'' and (length(data->>'url')>2000 or data->>'url' !~* '^https?://[^\s]+$') then raise exception '連結必須使用 http 或 https';end if;
end $$;
create function public.lock_trip_document_access(target_room uuid,kind text) returns void language plpgsql security definer set search_path=public,pg_temp as $$ begin
 perform 1 from room_members where room_id=target_room and user_id=auth.uid() and (kind='personal' or role in ('owner','editor')) for share;
 if not found then raise exception '沒有編輯權限';end if;
 perform 1 from rooms where id=target_room for update;
 if not found then raise exception '旅途不存在';end if;
end $$;
create function public.save_trip_document(payload jsonb,expected_version integer) returns public.trip_documents language plpgsql security definer set search_path=public,pg_temp as $$
declare old trip_documents;result trip_documents;rid uuid=(payload->>'room_id')::uuid;did uuid=(payload->>'id')::uuid;kind text=payload->>'section';rank integer;begin
 if kind is null or kind not in ('tickets','stays','checklists','notes','personal') then raise exception '頁面類型不正確';end if;
 perform lock_trip_document_access(rid,kind);
 select * into old from trip_documents where id=did for update;
 if old.id is not null and (old.room_id<>rid or old.section<>kind or old.owner_id is not null and old.owner_id<>auth.uid()) then raise exception '無法編輯此資料';end if;
 if old.id is not null and (old.version is distinct from expected_version or old.deleted_at is not null) or old.id is null and expected_version is distinct from 0 then raise exception 'CONFLICT: 資料已更新或刪除';end if;
 perform validate_trip_document(kind,payload->'content');
 if old.id is null then
  select coalesce(max(position),0)+1 into rank from trip_documents where room_id=rid and section=kind and (owner_id is null or owner_id=auth.uid());
  insert into trip_documents(id,room_id,section,owner_id,title,content,position,updated_by) values(did,rid,kind,case when kind='personal' then auth.uid() end,trim(payload->>'title'),payload->'content',rank,auth.uid()) returning * into result;
 else
  update trip_documents set title=trim(payload->>'title'),content=payload->'content',version=version+1,updated_at=now(),updated_by=auth.uid() where id=did returning * into result;
 end if;
 -- Private document contents must never enter the owner-readable shared activity log.
 if kind<>'personal' then insert into activity_logs(room_id,actor_id,action,before_data,after_data) values(rid,auth.uid(),'document_save',case when old.id is not null then to_jsonb(old) end,to_jsonb(result));end if;
 return result;
end $$;
create function public.delete_trip_document(document_id uuid,expected_version integer) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare old trip_documents;begin
 select * into old from trip_documents where id=document_id;
 if old.id is null or old.owner_id is not null and old.owner_id<>auth.uid() then raise exception '無法刪除此資料';end if;
 perform lock_trip_document_access(old.room_id,old.section);
 select * into old from trip_documents where id=document_id for update;
 if old.deleted_at is not null or old.version is distinct from expected_version then raise exception 'CONFLICT: 資料已更新或刪除';end if;
 update trip_documents set deleted_at=now(),version=version+1,updated_at=now(),updated_by=auth.uid() where id=document_id;
 if old.section<>'personal' then insert into activity_logs(room_id,actor_id,action,before_data) values(old.room_id,auth.uid(),'document_delete',to_jsonb(old));end if;
end $$;
create function public.copy_trip_document(source_id uuid,target_room uuid) returns public.trip_documents language plpgsql security definer set search_path=public,pg_temp as $$
declare source trip_documents;result trip_documents;data jsonb;begin
 -- Readability is checked before any copy; ownership never transfers from another person.
 select * into source from trip_documents where id=source_id and deleted_at is null and (owner_id is null or owner_id=auth.uid());
 if source.id is null or public.member_role(source.room_id) is null then raise exception '無法複製此資料';end if;
 perform lock_trip_document_access(target_room,source.section);
 data=source.content;
 if source.section in ('personal','checklists') then
  select jsonb_set(data,'{items}',coalesce(jsonb_agg(e||jsonb_build_object('checked',false,'assignee','','due','') order by rank),'[]')) into data from jsonb_array_elements(data->'items') with ordinality a(e,rank);
 end if;
 select * into result from save_trip_document(jsonb_build_object('id',gen_random_uuid(),'room_id',target_room,'section',source.section,'title',source.title,'content',data),0);
 return result;
end $$;
revoke execute on function public.validate_trip_document(text,jsonb),public.lock_trip_document_access(uuid,text),public.save_trip_document(jsonb,integer),public.delete_trip_document(uuid,integer),public.copy_trip_document(uuid,uuid) from public,anon,authenticated;
grant execute on function public.save_trip_document(jsonb,integer),public.delete_trip_document(uuid,integer),public.copy_trip_document(uuid,uuid) to authenticated;
alter table public.trip_documents replica identity full;
alter publication supabase_realtime add table public.trip_documents;
notify pgrst,'reload schema';
commit;
