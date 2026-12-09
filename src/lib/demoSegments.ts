import type {Item} from './client';
import {orderedEntries,type Entry,type Plan} from './segments.ts';
import {sortTime} from './itinerary.ts';
// One localStorage write commits both segment and entry changes in demo mode.
export function mutateDemo(input:Plan,name:string,args:Record<string,unknown>,actor:string):Plan {
 const p=structuredClone(input), now=new Date().toISOString();
 const conflict=()=>{throw Error('CONFLICT: 內容已更新、移動或刪除')};
 const segment=(id:unknown,version:unknown)=>{const s=p.segments.find(s=>s.id===id&&!s.deleted_at);if(!s||s.version!==version)return conflict();return s};
 const child=(id:unknown,version:unknown)=>{const e=p.entries.find(e=>e.id===id&&!e.deleted_at);if(!e||e.version!==version)return conflict();return e};
 const touch=(row:Item|Entry)=>Object.assign(row,{version:row.version+1,updated_at:now,updated_by:actor});
 if(name==='save_item'){
  const draft=args.payload as Item,old=p.segments.find(s=>s.id===draft.id);
  if(old){segment(draft.id,args.expected_version);const position=old.date!==draft.date?Math.max(0,...p.segments.map(s=>s.position||0))+1:old.position;Object.assign(old,draft,{position,location:''});touch(old)}
  else {if(args.expected_version!==0)conflict();p.segments.push({...draft,position:Math.max(0,...p.segments.map(s=>s.position||0))+1,version:1,updated_at:now,updated_by:actor})}
 }else if(name==='delete_item'){
  const s=segment(args.item_id,args.expected_version);s.deleted_at=now;touch(s);p.entries.filter(e=>e.item_id===s.id&&!e.deleted_at).forEach(e=>{e.deleted_at=now;touch(e)});
 }else if(name==='swap_itinerary_segments'){
  const a=segment(args.target_item,args.expected_version),b=segment(args.neighbor_item,args.neighbor_version);
  if(a.room_id!==b.room_id||a.date!==b.date||sortTime(a).slice(0,5)!==sortTime(b).slice(0,5))throw Error('只能調整同一天與時段的段落');
  [a.position,b.position]=[b.position,a.position];touch(a);touch(b);
 }else if(name==='save_itinerary_entry'){
  const draft=args.payload as Entry,parent=segment(draft.item_id,args.expected_parent_version),old=p.entries.find(e=>e.id===draft.id);
  if(old){child(old.id,args.expected_version);if(old.item_id!==draft.item_id)conflict();Object.assign(old,draft);touch(old)}
  else {if(args.expected_version!==0)conflict();p.entries.push({...draft,position:Math.max(0,...orderedEntries(p.entries,parent.id).map(e=>e.position))+1,version:1,updated_at:now,updated_by:actor})}touch(parent);
 }else {
  const e=child(args.entry_id,args.expected_version),parent=segment(e.item_id,name==='move_itinerary_entry'?args.source_version:args.expected_parent_version);
  if(name==='delete_itinerary_entry'){e.deleted_at=now;touch(e)}
  else if(name==='move_itinerary_entry'){
   const target=segment(args.target_item,args.target_version);if(target.id===parent.id||target.room_id!==parent.room_id)throw Error('只能移動到同一旅途其他段落');
   e.item_id=target.id;e.position=Math.max(0,...orderedEntries(p.entries,target.id).map(x=>x.position))+1;touch(e);touch(target);
  }else if(name==='reorder_itinerary_entry'){
   const siblings=orderedEntries(p.entries,parent.id),index=siblings.findIndex(x=>x.id===e.id),neighbor=siblings[index+Number(args.direction)];if(!neighbor)throw Error('已在最前或最後');
   [e.position,neighbor.position]=[neighbor.position,e.position];touch(e);touch(neighbor);
  }else throw Error('未知操作');
  touch(parent);
 }
 return p;
}
