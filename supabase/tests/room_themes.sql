-- Disposable Supabase test project only. Apply migrations 001–007. Rolls back.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
('dddddddd-dddd-4ddd-8ddd-dddddddddddd','theme-owner@example.test',now(),false),
('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','theme-viewer@example.test',now(),false);
select set_config('request.jwt.claim.sub','dddddddd-dddd-4ddd-8ddd-dddddddddddd',true);
create temporary table theme_room as select * from public.create_room('主色測試','2027-03-20','2027-03-24','Asia/Tokyo','房主','ocean');
grant select on theme_room to authenticated;
do $$ begin
 if (select theme from theme_room) <> 'ocean' then raise exception 'TEST FAILED: initial theme lost'; end if;
 perform public.update_room((select id from theme_room),'主色測試','2027-03-20','2027-03-24','rose');
 if (select theme from public.rooms where id=(select id from theme_room)) <> 'rose' then raise exception 'TEST FAILED: theme update lost'; end if;
 begin
  perform public.update_room((select id from theme_room),'主色測試','2027-03-20','2027-03-24','invalid');
  raise exception 'TEST FAILED: invalid theme accepted';
 exception when check_violation then null; end;
end $$;
insert into public.room_members select id,'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','唯讀','viewer' from theme_room;
select set_config('request.jwt.claim.sub','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',true);
set local role authenticated;
do $$ begin
 if not exists(select 1 from public.rooms where theme='rose') then raise exception 'TEST FAILED: theme not shared'; end if;
 begin
  perform public.update_room((select id from theme_room),'越權修改','2027-03-20','2027-03-24','slate');
  raise exception 'TEST FAILED: viewer changed theme';
 exception when others then if sqlerrm not like '%僅房主%' then raise; end if; end;
end $$;
reset role;
rollback;
