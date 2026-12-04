-- Apply after 001 and 002. Requests confer no room membership or itinerary access.
create table public.room_join_requests (
 room_id uuid not null references public.rooms on delete cascade,
 user_id uuid not null references auth.users on delete cascade,
 nickname text not null check(length(nickname) between 1 and 40),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 created_at timestamptz not null default now(), reviewed_at timestamptz,
 primary key(room_id,user_id)
);
alter table public.room_join_requests enable row level security;
revoke all on public.room_join_requests from anon,authenticated;
grant select on public.room_join_requests to authenticated;
create policy requests_read on public.room_join_requests for select to authenticated
using(user_id=auth.uid() or public.member_role(room_id)='owner');
-- Return only request metadata, never room content before approval.
drop function public.join_room(text,text);
create function public.join_room(invite_token text,display_name text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare inv room_invites; req room_join_requests;
begin
 if auth.uid() is null then raise exception '請先建立訪客身分或登入'; end if;
 select * into inv from room_invites where token_hash=encode(sha256(convert_to(invite_token,'UTF8')),'hex') for update;
 if inv.id is null or inv.disabled or inv.expires_at<=now() then raise exception '邀請無效、已停用或已過期'; end if;
 if exists(select 1 from room_members where room_id=inv.room_id and user_id=auth.uid()) then
  return jsonb_build_object('room_id',inv.room_id,'status','approved');
 end if;
 insert into room_join_requests(room_id,user_id,nickname) values(inv.room_id,auth.uid(),display_name)
 on conflict(room_id,user_id) do nothing;
 select * into req from room_join_requests where room_id=inv.room_id and user_id=auth.uid();
 if req.status='rejected' then raise exception '此申請已被拒絕或移除，請聯絡房主'; end if;
 return jsonb_build_object('room_id',inv.room_id,'status',req.status);
end $$;
create function public.review_join_request(target_room uuid,target_user uuid,approve boolean) returns void
language plpgsql security definer set search_path=public as $$
declare req room_join_requests;
begin
 perform require_owner(target_room);
 select * into req from room_join_requests where room_id=target_room and user_id=target_user for update;
 if req.user_id is null or req.status<>'pending' then raise exception '申請不存在或已處理'; end if;
 if approve then
  insert into room_members(room_id,user_id,nickname,role) values(target_room,target_user,req.nickname,'viewer') on conflict do nothing;
 end if;
 update room_join_requests set status=case when approve then 'approved' else 'rejected' end,reviewed_at=now()
 where room_id=target_room and user_id=target_user;
end $$;
-- All invitations now request read-only admission; editing is granted separately by the owner.
create or replace function public.create_invite(target_room uuid,invite_role text default 'viewer',expires_hours integer default 24) returns text
language plpgsql security definer set search_path=public as $$
declare token text;
begin
 perform require_owner(target_room);perform 1 from rooms where id=target_room for update;
 if invite_role is distinct from 'viewer' or expires_hours is null or expires_hours not between 1 and 720 then raise exception '邀請僅支援唯讀申請，有效期限為 1–720 小時'; end if;
 update room_invites set disabled=true where room_id=target_room;
 token=encode(gen_random_bytes(18),'hex');
 insert into room_invites(room_id,token_hash,role,expires_at) values(target_room,encode(sha256(convert_to(token,'UTF8')),'hex'),'viewer',now()+make_interval(hours=>expires_hours));
 return token;
end $$;
create or replace function public.manage_member(target_room uuid,target_user uuid,new_role text) returns void
language plpgsql security definer set search_path=public as $$
begin
 perform require_owner(target_room);
 if (select role from room_members where room_id=target_room and user_id=target_user)='owner' then raise exception '不可更改房主'; end if;
 if new_role='remove' then
  insert into room_join_requests(room_id,user_id,nickname,status,reviewed_at)
  select room_id,user_id,nickname,'rejected',now() from room_members where room_id=target_room and user_id=target_user
  on conflict(room_id,user_id) do update set status='rejected',reviewed_at=now();
  delete from room_members where room_id=target_room and user_id=target_user;
 elsif new_role in ('editor','viewer') then
  update room_members set role=new_role where room_id=target_room and user_id=target_user;
 else raise exception '無效角色'; end if;
end $$;
revoke execute on function public.join_room(text,text),public.review_join_request(uuid,uuid,boolean) from public,anon;
grant execute on function public.join_room(text,text),public.review_join_request(uuid,uuid,boolean) to authenticated;
