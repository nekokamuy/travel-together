-- Run in a disposable Supabase project after migration. All fixtures roll back.
begin;
insert into auth.users(id,email,email_confirmed_at) values
('11111111-1111-4111-8111-111111111111','owner@example.test',now()),
('22222222-2222-4222-8222-222222222222','viewer@example.test',now()),
('33333333-3333-4333-8333-333333333333','stranger@example.test',now());
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
create temporary table fixtures as select * from public.create_room('測試旅程','2027-03-20','2027-03-24','Asia/Tokyo','房主');
insert into public.room_members select id,'22222222-2222-4222-8222-222222222222','唯讀','viewer' from fixtures;
select public.save_item(jsonb_build_object('id','44444444-4444-4444-8444-444444444444','room_id',id,'name','測試景點','date','2027-03-20','category','景點'),0) from fixtures;
do $$ begin
begin perform public.save_item(jsonb_build_object('id','44444444-4444-4444-8444-444444444444','room_id',(select id from fixtures),'name','覆蓋','date','2027-03-20','category','景點'),0); raise exception 'TEST FAILED: stale version accepted'; exception when others then if sqlerrm not like '%CONFLICT%' then raise; end if; end;
begin perform public.update_room((select id from fixtures),'測試旅程','2027-03-21','2027-03-24');raise exception 'TEST FAILED: date shrink accepted';exception when others then if sqlerrm not like '%範圍外%' then raise;end if;end;
end $$;

-- Approximate time storage and database validation (requires migration 002).
select public.save_item(jsonb_build_object('id','55555555-5555-4555-8555-555555555555','room_id',id,'name','下午散步','date','2027-03-21','category','景點','time_period','下午'),0) from fixtures;
do $$ begin
if not exists(select 1 from public.itinerary_items where id='55555555-5555-4555-8555-555555555555' and time_period='下午' and start_time is null) then raise exception 'TEST FAILED: period not saved'; end if;
begin
perform public.save_item(jsonb_build_object('id','55555555-5555-4555-8555-555555555555','room_id',(select id from fixtures),'name','混合時間','date','2027-03-21','category','景點','time_period','上午','start_time','09:00'),1);
raise exception 'TEST FAILED: mixed time modes accepted';
exception when check_violation then null; end;
begin
perform public.save_item(jsonb_build_object('id','55555555-5555-4555-8555-555555555555','room_id',(select id from fixtures),'name','無效時段','date','2027-03-21','category','景點','time_period','隨時'),1);
raise exception 'TEST FAILED: unknown period accepted';
exception when check_violation then null; end;
end $$;

select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
begin perform public.delete_item('44444444-4444-4444-8444-444444444444',1);raise exception 'TEST FAILED: viewer deleted';exception when others then if sqlerrm not like '%沒有編輯權限%' then raise;end if;end;
end $$;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
set local role authenticated;
do $$ begin if exists(select 1 from public.rooms) then raise exception 'TEST FAILED: nonmember can read';end if;end $$;
reset role;
rollback;
