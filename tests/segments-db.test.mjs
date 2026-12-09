import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const owner=uuid(1),editor=uuid(2),viewer=uuid(3),outsider=uuid(4),room=uuid(10),otherRoom=uuid(11),a=uuid(20),b=uuid(21),c=uuid(22),removed=uuid(23);
const migration=n=>readFileSync(new URL('../supabase/migrations/'+n,import.meta.url),'utf8').replace(/^\uFEFF/,'');
test('segment migration and RPC permissions execute in PostgreSQL',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 // Supabase owns auth and these roles; only its auth.uid contract is simulated here.
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema public,auth to authenticated,anon;grant execute on function auth.uid() to authenticated;create publication supabase_realtime;`);
 for(const name of ['202612040001_initial.sql','202612040002_time_period.sql','202612040003_join_approval.sql','202612040004_account_room_owner.sql','202612040006_all_day_period.sql','202612040009_repair_room_theme_setup.sql','202612040010_trip_wording.sql','202612090011_daily_themes_weather.sql'])await db.exec(migration(name).replace('create extension if not exists pgcrypto;',''));
 await db.query(`insert into auth.users(id,email) values($1,'owner@example.test'),($2,'editor@example.test'),($3,null),($4,null)`,[owner,editor,viewer,outsider]);
 await db.query(`insert into rooms(id,name,start_date,end_date,owner_id) values($1,'Test','2027-03-20','2027-03-24',$3),($2,'Other','2027-03-20','2027-03-24',$3)`,[room,otherRoom,owner]);
 await db.query(`insert into room_members values($1,$2,'Owner','owner'),($1,$3,'Editor','editor'),($1,$4,'Viewer','viewer'),($5,$2,'Owner','owner')`,[room,owner,editor,viewer,otherRoom]);
 for(const [id,rid,date,period,category] of [[a,room,'2027-03-20','下午','景點'],[b,room,'2027-03-20','下午','交通'],[c,room,'2027-03-21','上午','其他'],[removed,room,'2027-03-20',null,'景點']])await db.query(`insert into itinerary_items(id,room_id,name,date,time_period,category,location,notes,updated_by,deleted_at) values($1,$2,'銀座',$3,$4,$5,'奧野大樓 東京','保留原本的備註',$6,$7)`,[id,rid,date,period,category,owner,id===removed?'2026-12-01T00:00:00Z':null]);
 await db.query("update itinerary_items set location=repeat('地',600),notes=repeat('註',13000) where id=$1",[c]);
 await db.exec(migration('202612090012_itinerary_segments.sql'));
 const q=async(sql,params=[])=> (await db.query(sql,params)).rows;
 const rpc=async(name,args)=>{const keys=Object.keys(args);return q(`select * from ${name}(${keys.map((key,i)=>`${key} => $${i+1}`).join(',')})`,Object.values(args))};
 const getSegment=async id=>(await q('select * from itinerary_items where id=$1',[id]))[0];
 const getEntry=async id=>(await q('select * from itinerary_entries where id=$1',[id]))[0];
 const entryA=(await q('select * from itinerary_entries where item_id=$1',[a]))[0].id;
 async function asUser(user,fn){await db.exec('savepoint acting');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);await db.exec('set role authenticated');try{return await fn()}finally{await db.exec('rollback to savepoint acting;release savepoint acting')}}
 async function check(name,fn){await t.test(name,async()=>{await db.exec('begin');try{await fn()}finally{await db.exec('rollback')}})}
 await check('legacy maps and notes migrate once; deleted records stay deleted; original shape is archived',async()=>{
  assert.equal((await q('select * from itinerary_entries')).length,3);
  const parent=await getSegment(a),entry=await getEntry(entryA);assert.equal(parent.version,2);assert.equal(parent.notes,'');assert.equal(entry.map_query,'奧野大樓 東京');assert.equal(entry.notes,'保留原本的備註');
  assert.equal((await q("select * from activity_logs where action='migrate_segment'")).length,3);
  assert.equal((await q('select kind from itinerary_entries where item_id=$1',[b]))[0].kind,'transport');
  assert.equal((await q('select kind from itinerary_entries where item_id=$1',[c]))[0].kind,'note');
  const long=(await q('select * from itinerary_entries where item_id=$1',[c]))[0];assert.equal(long.map_query.length,600);assert.equal(long.notes.length,13000);
 });
 await check('viewer reads but cannot write',async()=>{
  await asUser(viewer,async()=>{assert.equal((await q('select * from itinerary_entries')).length,3);await assert.rejects(rpc('delete_item',{item_id:a,expected_version:2}),/沒有編輯權限/)});
 });
 // Each rejected statement needs a fresh transaction because PostgreSQL aborts failed transactions.
 await check('outsider sees no segment or entry rows',()=>asUser(outsider,async()=>{assert.equal((await q('select * from itinerary_entries')).length,0);assert.equal((await q('select * from itinerary_items')).length,0)}));
 await check('direct entry writes are denied',()=>asUser(editor,()=>assert.rejects(q("update itinerary_entries set name='hacked'"),/permission denied/)));
 await check('private locking helper cannot be called by clients',()=>asUser(editor,()=>assert.rejects(rpc('lock_itinerary_editor',{target_room:room}),/permission denied/)));
 await check('entry save bumps parent and rejects stale simultaneous edit',()=>asUser(editor,async()=>{
  const e=await getEntry(entryA);await rpc('save_itinerary_entry',{payload:{...e,name:'奧野大樓'},expected_version:e.version,expected_parent_version:2});assert.equal((await getEntry(entryA)).version,2);assert.equal((await getSegment(a)).version,3);
  await assert.rejects(rpc('save_itinerary_entry',{payload:{...e,name:'stale'},expected_version:e.version,expected_parent_version:2}),/CONFLICT/);
 }));
 await check('null expected version cannot bypass conflict detection',()=>asUser(editor,()=>assert.rejects(rpc('save_itinerary_entry',{payload:{id:entryA,item_id:a,room_id:room,name:'bad',kind:'place'},expected_version:null,expected_parent_version:2}),/CONFLICT/)));
 await check('entry moves to another day without losing map/notes and bumps both parents',()=>asUser(owner,async()=>{
  await rpc('move_itinerary_entry',{entry_id:entryA,target_item:c,expected_version:1,source_version:2,target_version:2});const e=await getEntry(entryA);assert.equal(e.item_id,c);assert.equal(e.map_query,'奧野大樓 東京');assert.equal(e.position,2);assert.equal(e.version,2);assert.equal((await getSegment(a)).version,3);assert.equal((await getSegment(c)).version,3);
  assert.equal((await q("select * from activity_logs where action='entry_move'")).length,1);
 }));
 await check('cross-room move denied even for a member of both rooms',async()=>{
  const target=uuid(30);await db.query(`insert into itinerary_items(id,room_id,name,date,category,updated_by,position) values($1,$2,'Elsewhere','2027-03-20','其他',$3,1)`,[target,otherRoom,owner]);
  await asUser(owner,()=>assert.rejects(rpc('move_itinerary_entry',{entry_id:entryA,target_item:target,expected_version:1,source_version:2,target_version:1}),/同一旅途/));
 });
 await check('entry reorder swaps adjacent siblings, preserving stable order and incrementing versions',()=>asUser(editor,async()=>{
  const extra=uuid(40);await rpc('save_itinerary_entry',{payload:{id:extra,item_id:a,room_id:room,kind:'note',name:'交通提醒'},expected_version:0,expected_parent_version:2});
  await rpc('reorder_itinerary_entry',{entry_id:extra,direction:-1,expected_version:1,expected_parent_version:3});assert.equal((await getEntry(extra)).position,1);assert.equal((await getEntry(entryA)).position,2);assert.equal((await getSegment(a)).version,4);
 }));
 await check('same-time segment swap executes with adjacency checks',()=>asUser(editor,async()=>{
  await rpc('swap_itinerary_segments',{target_item:a,neighbor_item:b,expected_version:2,neighbor_version:2});assert.equal((await getSegment(a)).position,2);assert.equal((await getSegment(b)).position,1);
 }));
 await check('different-time segment swap is rejected',()=>asUser(editor,()=>assert.rejects(rpc('swap_itinerary_segments',{target_item:a,neighbor_item:c,expected_version:2,neighbor_version:2}),/同一天/)));
 await check('deleting a segment soft-deletes all children and logs recoverable data',()=>asUser(owner,async()=>{
  await rpc('delete_item',{item_id:a,expected_version:2});assert.ok((await getSegment(a)).deleted_at);assert.equal((await q('select * from itinerary_entries where item_id=$1',[a])).length,0);
  const log=(await q("select before_data from activity_logs where action='segment_delete'"))[0].before_data;assert.equal(log.entries.length,1);assert.equal(log.entries[0].map_query,'奧野大樓 東京');
 }));
 await check('deleted child invalidates stale parent version and remains in audit history',()=>asUser(owner,async()=>{
  await rpc('delete_itinerary_entry',{entry_id:entryA,expected_version:1,expected_parent_version:2});assert.ok((await getEntry(entryA)).deleted_at);assert.equal((await getSegment(a)).version,3);
  assert.equal((await q("select before_data from activity_logs where action='entry_delete'"))[0].before_data.id,entryA);
 }));
 await check('removed member immediately loses read and write access',async()=>{
  await db.query('delete from room_members where room_id=$1 and user_id=$2',[room,editor]);
  await asUser(editor,async()=>{assert.equal((await q('select * from itinerary_entries')).length,0);await assert.rejects(rpc('delete_item',{item_id:a,expected_version:2}),/沒有編輯權限/)});
 });
 await check('segment save supports all-day and date changes append to target order',()=>asUser(editor,async()=>{
  const old=await getSegment(a);await rpc('save_item',{payload:{...old,date:'2027-03-21',time_period:'整日',location:''},expected_version:2});const row=await getSegment(a);assert.equal(row.time_period,'整日');assert.ok(row.position>(await getSegment(c)).position);
 }));
 await check('trip dates cannot exclude active segments',()=>asUser(owner,()=>assert.rejects(rpc('update_room',{target_room:room,trip_name:'Short',first_date:'2027-03-22',last_date:'2027-03-24',trip_theme:'forest'}),/範圍外/)));
 await check('out-of-range new segment rejected by backend',()=>asUser(editor,()=>assert.rejects(rpc('save_item',{payload:{id:uuid(50),room_id:room,name:'Bad date',date:'2027-03-30'},expected_version:0}),/日期超出/)));
});
