-- Disposable Supabase test project only. Apply migrations through 011 first.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
('12121212-1212-4212-8212-121212121212','days-owner@example.test',now(),false),
('23232323-2323-4232-8232-232323232323','days-viewer@example.test',null,true),
('34343434-3434-4343-8343-343434343434','days-outsider@example.test',null,true);
select set_config('request.jwt.claim.sub','12121212-1212-4212-8212-121212121212',true);
create temporary table daily_fixture as select * from public.create_room('每日設定測試',(now() at time zone 'Asia/Tokyo')::date-1,(now() at time zone 'Asia/Tokyo')::date+2,'Asia/Tokyo','房主');
grant select on daily_fixture to authenticated,service_role;
insert into public.room_members select id,'23232323-2323-4232-8232-232323232323','唯讀','viewer' from daily_fixture;
do $$ declare target uuid=(select id from daily_fixture); today date=(now() at time zone 'Asia/Tokyo')::date; location jsonb='{"name":"東京","latitude":35.68,"longitude":139.69,"timezone":"Asia/Tokyo"}';begin
 if (select count(*) from public.room_days where room_id=target)<>4 then raise exception 'TEST FAILED: daily rows not generated';end if;
 perform public.save_room_day(target,today,jsonb_build_object('title','散步尋寶','location',location),1);
 begin
  perform public.save_room_day(target,today,jsonb_build_object('title','覆蓋草稿','location',location),1);
  raise exception 'TEST FAILED: stale daily version accepted';
 exception when others then if sqlerrm not like '%CONFLICT%' then raise;end if;end;
 perform public.save_room_day(target,today-1,jsonb_build_object('title','','location',location),1);
 begin
  perform public.update_room(target,'縮短測試',today+1,today+2);
  raise exception 'TEST FAILED: configured daily rows deleted';
 exception when others then if sqlerrm not like '%每日主題或目的地%' then raise;end if;end;
end $$;
select set_config('request.jwt.claim.sub','23232323-2323-4232-8232-232323232323',true);
set local role authenticated;
do $$ begin
 if not exists(select 1 from public.room_days where title='散步尋寶') then raise exception 'TEST FAILED: member cannot read';end if;
 begin
  perform public.save_room_day((select id from daily_fixture),(now() at time zone 'Asia/Tokyo')::date,'{"title":"越權"}',2);
  raise exception 'TEST FAILED: viewer changed daily settings';
 exception when others then if sqlerrm not like '%沒有編輯權限%' then raise;end if;end;
 if has_function_privilege(current_user,'public.store_day_weather(uuid,date,jsonb,text,jsonb)','EXECUTE') then raise exception 'TEST FAILED: client can forge weather';end if;
end $$;
reset role;
-- Plant the final successful forecast for yesterday before testing the freeze guard.
insert into public.room_day_weather(room_id,date,location_key,data,fetched_at)
select id,start_date,'35.6800,139.6900,Asia/Tokyo','{"code":0,"low":10,"high":20,"rain":0}',now()-interval '2 days' from daily_fixture;
set local role service_role;
do $$ declare target uuid=(select id from daily_fixture);today date=(now() at time zone 'Asia/Tokyo')::date;location jsonb='{"name":"東京","latitude":35.68,"longitude":139.69,"timezone":"Asia/Tokyo"}';begin
 if public.claim_day_weather(target,today-1,location,'35.6800,139.6900,Asia/Tokyo',true) then raise exception 'TEST FAILED: expired day can refresh';end if;
 perform public.store_day_weather(target,today-1,location,'35.6800,139.6900,Asia/Tokyo','{"code":99}');
 if (select data->>'code' from public.room_day_weather where room_id=target and date=today-1)<>'0' then raise exception 'TEST FAILED: historical snapshot overwritten';end if;
 if not public.claim_day_weather(target,today,location,'35.6800,139.6900,Asia/Tokyo') then raise exception 'TEST FAILED: first refresh was not granted';end if;
 if public.claim_day_weather(target,today,location,'35.6800,139.6900,Asia/Tokyo') then raise exception 'TEST FAILED: concurrent refresh lease granted';end if;
 perform public.store_day_weather(target,today,location,'35.6800,139.6900,Asia/Tokyo','{"code":0,"low":10,"high":20,"rain":0}');
 if public.claim_day_weather(target,today,location,'35.6800,139.6900,Asia/Tokyo',true) then raise exception 'TEST FAILED: manual refresh bypassed cooldown';end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub','34343434-3434-4343-8343-343434343434',true);
set local role authenticated;
do $$ begin
 if exists(select 1 from public.room_days) or exists(select 1 from public.room_day_weather) then raise exception 'TEST FAILED: outsider can read';end if;
end $$;
reset role;
rollback;
