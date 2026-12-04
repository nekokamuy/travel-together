-- Disposable test project only. Apply all migrations through 005 first. Fixtures roll back.
begin;
insert into auth.users(id,email,email_confirmed_at) values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','approval-owner@example.test',now()),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','approval-guest@example.test',null);
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
create temporary table approval_room as select * from public.create_room('核准測試','2027-03-20','2027-03-24','Asia/Tokyo','房主');
create temporary table approval_token as select public.create_invite(id) as token from approval_room;
do $$ begin
 if (select token from approval_token) !~ '^[0-9a-f]{36}$' then raise exception 'TEST FAILED: malformed invitation token'; end if;
 if not exists(select 1 from public.room_invites where room_id=(select id from approval_room) and not disabled and role='viewer' and expires_at>now()) then raise exception 'TEST FAILED: valid invitation missing'; end if;
end $$;
grant select on approval_room,approval_token to authenticated;
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true);
set local role authenticated;
select public.join_room(token,'訪客') from approval_token;
do $$ begin
 if exists(select 1 from public.rooms) or exists(select 1 from public.itinerary_items) or exists(select 1 from public.room_members) then raise exception 'TEST FAILED: pending guest can read room'; end if;
 if not exists(select 1 from public.room_join_requests where status='pending') then raise exception 'TEST FAILED: request missing'; end if;
 begin
  perform public.review_join_request((select id from approval_room),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true);
  raise exception 'TEST FAILED: guest approved own request';
 exception when others then if sqlerrm not like '%僅房主%' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
set local role authenticated;
select public.review_join_request(id,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true) from approval_room;
reset role;
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true);
set local role authenticated;
do $$ begin
 if not exists(select 1 from public.rooms) then raise exception 'TEST FAILED: approved guest cannot read'; end if;
 if public.member_role((select id from approval_room)) is distinct from 'viewer' then raise exception 'TEST FAILED: approval did not default to viewer'; end if;
 begin
  perform public.save_item(jsonb_build_object('id','cccccccc-cccc-4ccc-8ccc-cccccccccccc','room_id',(select id from approval_room),'name','不允許寫入','date','2027-03-20','category','景點'),0);
  raise exception 'TEST FAILED: viewer wrote itinerary';
 exception when others then if sqlerrm not like '%沒有編輯權限%' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
set local role authenticated;
select public.manage_member(id,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','remove') from approval_room;
reset role;
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true);
set local role authenticated;
do $$ begin
 if exists(select 1 from public.rooms) then raise exception 'TEST FAILED: removed guest can read'; end if;
 begin
  perform public.join_room((select token from approval_token),'再次申請');
  raise exception 'TEST FAILED: removed guest rejoined';
 exception when others then if sqlerrm not like '%已被拒絕或移除%' then raise; end if; end;
end $$;
reset role;
rollback;
