import type { Item } from './client';
import {sorted} from './itinerary.ts';
export type Entry = {id:string;item_id:string;room_id:string;kind:'place'|'transport'|'note';name:string;map_query:string;notes:string;position:number;version:number;updated_at:string;updated_by:string;deleted_at?:string|null};
export type Plan = {format:1;segments:Item[];entries:Entry[]};
export const orderedEntries=(entries:Entry[],parent:string)=>entries.filter(e=>e.item_id===parent&&!e.deleted_at).sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id));
export function migrateLegacy(items:Item[],id:()=>string):Plan {
 const active=sorted(items.filter(i=>!i.deleted_at)).sort((a,b)=>a.date.localeCompare(b.date));
 return {format:1,segments:active.map((s,index)=>({...s,location:'',notes:'',position:index+1,version:s.version+1})),entries:active.map(s=>({id:id(),item_id:s.id,room_id:s.room_id,kind:s.category==='交通'?'transport':s.category==='其他'?'note':'place',name:s.name,map_query:s.location,notes:s.notes,position:1,version:1,updated_at:s.updated_at,updated_by:s.updated_by}))};
}
export const planKey=(room:string,user:string,cloud:boolean)=>`${cloud?'cloud':'demo'}:plan:${cloud?user+':':''}${room}`;
export function readDemo(room:string,fallback:Item[],id:()=>string):Plan {
 const key=planKey(room,'',false),saved=localStorage.getItem(key);
 if(saved)return JSON.parse(saved) as Plan;
 const old=localStorage.getItem(`demo:items:${room}`);
 const plan=migrateLegacy(old?JSON.parse(old):fallback,id);
 localStorage.setItem(key,JSON.stringify(plan));return plan;
}
export function writeDemo(room:string,plan:Plan){localStorage.setItem(planKey(room,'',false),JSON.stringify(plan))}
