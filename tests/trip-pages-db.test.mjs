import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const owner=id(1),editor=id(2),viewer=id(3),outsider=id(4),room=id(10),target=id(11),shared=id(20),personal=id(21),otherPrivate=id(22),note=id(23);
const migration=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8').replace(/^\uFEFF/,'');
test('trip pages enforce shared roles, personal privacy and versioned writes in PostgreSQL',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema public,auth to authenticated,anon;grant execute on function auth.uid() to authenticated;create publication supabase_realtime;`);
 await db.exec(migration('202612040001_initial.sql').replace('create extension if not exists pgcrypto;',''));
 await db.exec(migration('202612100013_trip_pages.sql'));
 const q=async(sql,params=[])=> (await db.query(sql,params)).rows;
 const rpc=(name,args)=>q(`select * from ${name}(${Object.keys(args).map((key,index)=>`${key}=>$${index+1}`).join(',')})`,Object.values(args));
 await q('insert into auth.users(id) values($1),($2),($3),($4)',[owner,editor,viewer,outsider]);
 await q("insert into rooms(id,name,start_date,end_date,owner_id) values($1,'Test','2027-03-20','2027-03-24',$3),($2,'Target','2027-03-20','2027-03-24',$3)",[room,target,owner]);
 await q("insert into room_members values($1,$2,'Owner','owner'),($1,$3,'Editor','editor'),($1,$4,'Guest','viewer'),($5,$2,'Owner','owner'),($5,$4,'Guest','viewer')",[room,owner,editor,viewer,target]);
 const list={mode:'check',items:[{id:'item-1',text:'護照',checked:true,assignee:'Guest',due:'2027-03-19'},{id:'item-2',text:'網卡',checked:false}]};
 for(const [did,section,uid,title,content] of [[shared,'checklists',null,'出發確認',list],[personal,'personal',viewer,'秘密伴手禮',list],[otherPrivate,'personal',owner,'房主自己的清單',list],[note,'notes',null,'雨天備案',{body:'原始筆記',pinned:true}]])await q('insert into trip_documents(id,room_id,section,owner_id,title,content,position,updated_by) values($1,$2,$3,$4,$5,$6,1,$7)',[did,room,section,uid,title,content,uid||owner]);
 async function user(uid,fn){await db.exec('savepoint acting');await q("select set_config('request.jwt.claim.sub',$1,false)",[uid]);await db.exec('set role authenticated');try{return await fn()}finally{await db.exec('rollback to savepoint acting;release savepoint acting')}}
 async function check(name,fn){await t.test(name,async()=>{await db.exec('begin');try{await fn()}finally{await db.exec('rollback')}})}
 const fetch=async did=>(await q('select * from trip_documents where id=$1',[did]))[0];
 const save=(doc,version=doc.version)=>rpc('save_trip_document',{payload:doc,expected_version:version});
 await check('room owner cannot read another member personal list',()=>user(owner,async()=>{const rows=await q('select * from trip_documents');assert.equal(rows.length,3);assert.equal(rows.some(r=>r.id===personal),false)}));
 await check('viewer can read shared and own personal pages, not someone else personal page',()=>user(viewer,async()=>{const rows=await q('select * from trip_documents');assert.equal(rows.length,3);assert.equal(rows.some(r=>r.id===otherPrivate),false)}));
 await check('outsider reads no documents',()=>user(outsider,async()=>assert.equal((await q('select * from trip_documents')).length,0)));
 await check('viewer cannot modify shared checklist even to toggle one checkbox',()=>user(viewer,async()=>{const doc=await fetch(shared);doc.content.items[0].checked=false;await assert.rejects(save(doc),/沒有編輯權限/)}));
 await check('viewer can create their own personal lists and cannot assign a different owner',()=>user(viewer,async()=>{const [saved]=await save({id:id(30),room_id:room,section:'personal',owner_id:owner,title:'新清單',content:list},0);assert.equal(saved.owner_id,viewer);assert.equal(saved.version,1)}));
 await check('even owner cannot forge an update for someone else personal list',()=>user(owner,()=>assert.rejects(save({id:personal,room_id:room,section:'personal',title:'窺看',content:list,version:1}),/無法編輯/)));
 await check('personal lists cannot be converted to shared records',()=>user(viewer,()=>assert.rejects(save({id:personal,room_id:room,section:'notes',title:'leak',content:{body:'x'},version:1}),/沒有編輯權限|無法編輯/)));
 await check('direct table writes and private helper calls are denied',()=>user(editor,()=>assert.rejects(q("update trip_documents set title='hacked'"),/permission denied/)));
 await check('private access helper cannot be called directly',()=>user(viewer,()=>assert.rejects(rpc('lock_trip_document_access',{target_room:room,kind:'personal'}),/permission denied/)));
 await check('editor can rename and switch checklist to bullet without losing items',()=>user(editor,async()=>{const doc=await fetch(shared);const [saved]=await save({...doc,title:'行李',content:{...doc.content,mode:'bullet'}});assert.equal(saved.version,2);assert.equal(saved.content.items[0].checked,true);assert.equal(saved.content.mode,'bullet')}));
 await check('stale update preserves first save',()=>user(editor,async()=>{const doc=await fetch(note);await save({...doc,content:{body:'先儲存',pinned:false}});await assert.rejects(save({...doc,title:'後儲存'}),/CONFLICT/)}));
 await check('null version cannot bypass optimistic concurrency',()=>user(editor,async()=>{const doc=await fetch(note);await assert.rejects(save(doc,null),/CONFLICT/)}));
 await check('copy clears checkbox state, assignments and deadlines, preserving source content',()=>user(owner,async()=>{const [copied]=await rpc('copy_trip_document',{source_id:shared,target_room:target});assert.equal(copied.room_id,target);assert.notEqual(copied.id,shared);assert.equal(copied.content.items[0].checked,false);assert.equal(copied.content.items[0].assignee,'');assert.equal(copied.content.items[0].due,'');assert.equal((await fetch(shared)).content.items[0].checked,true)}));
 await check('viewer can copy their own personal list to another joined trip',()=>user(viewer,async()=>{const [copied]=await rpc('copy_trip_document',{source_id:personal,target_room:target});assert.equal(copied.owner_id,viewer);assert.equal(copied.content.items[0].checked,false)}));
 await check('owner cannot copy someone else private list',()=>user(owner,()=>assert.rejects(rpc('copy_trip_document',{source_id:personal,target_room:target}),/無法複製/)));
 await check('shared copy still requires destination editing rights',()=>user(viewer,()=>assert.rejects(rpc('copy_trip_document',{source_id:shared,target_room:target}),/沒有編輯權限/)));
 await check('source membership is required to copy even if destination belongs to user',async()=>{await q('delete from room_members where room_id=$1 and user_id=$2',[room,owner]);await user(owner,()=>assert.rejects(rpc('copy_trip_document',{source_id:shared,target_room:target}),/無法複製/))});
 await check('soft delete is versioned and cannot be overwritten by an old draft',()=>user(editor,async()=>{const doc=await fetch(note);await rpc('delete_trip_document',{document_id:note,expected_version:1});assert.ok((await fetch(note)).deleted_at);await assert.rejects(save(doc),/CONFLICT/)}));
 await check('owner cannot delete someone else personal list',()=>user(owner,()=>assert.rejects(rpc('delete_trip_document',{document_id:personal,expected_version:1}),/無法刪除/)));
 await check('private content never enters shared owner-readable activity logs',async()=>{
  await q("select set_config('request.jwt.claim.sub',$1,false)",[viewer]);await db.exec('set role authenticated');const doc=await fetch(personal);await save({...doc,title:'不能外洩的秘密'});await rpc('delete_trip_document',{document_id:personal,expected_version:2});await db.exec('reset role');
  await user(owner,async()=>{assert.equal(JSON.stringify(await q('select * from activity_logs')).includes('不能外洩'),false);assert.equal((await q('select * from activity_logs')).length,0)});
 });
 await check('removed member loses private and shared read/write access',async()=>{await q('delete from room_members where room_id=$1 and user_id=$2',[room,viewer]);await user(viewer,async()=>{assert.equal((await q('select * from trip_documents')).length,0);await assert.rejects(save({id:personal,room_id:room,section:'personal',title:'x',content:list,version:1}),/沒有編輯權限/)})});
 for(const [name,section,content] of [['script links','tickets',{kind:'票券',url:'javascript:alert(1)'}],['duplicate item IDs','personal',{mode:'check',items:[list.items[0],list.items[0]]}],['invalid due dates','checklists',{mode:'check',items:[{id:'1',text:'a',checked:false,due:'2027-02-30'}]}],['invalid boolean','personal',{mode:'check',items:[{id:'1',text:'a',checked:'yes'}]}],['invalid stay dates','stays',{check_in:'2027-03-22',check_out:'2027-03-20'}],['invalid note shape','notes',{body:{html:'bad'}}]])await check(`reject ${name}`,()=>user(owner,()=>assert.rejects(save({id:id(99),room_id:room,section,title:'Bad',content},0))));
});
