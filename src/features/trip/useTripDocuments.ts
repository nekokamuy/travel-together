import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase as db} from '../../lib/client';
import {createId} from '../../lib/id';
import {copiedContent,localDocumentKey,saveLocalDocument,visibleDocuments,type TripDocument,type TripSection} from '../../lib/tripDocuments';
function read(key:string):TripDocument[]{try{const value=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(value)?value:[]}catch{return []}}
function cache(key:string,rows:TripDocument[]){try{localStorage.setItem(key,JSON.stringify(rows))}catch{/* optional read cache */}}
export function useTripDocuments(roomId:string,userId:string,role:string){
 const key=localDocumentKey(roomId,userId,!!db);
 const [rows,setRows]=useState<TripDocument[]>(()=>read(key)),[error,setError]=useState(''),[loaded,setLoaded]=useState(!db);
 const alive=useRef(true),ticket=useRef(0);
 const refresh=useCallback(async()=>{
  const current=++ticket.current;
  if(!db){if(alive.current){setRows(read(key));setLoaded(true)}return}
  if(!navigator.onLine)return;
  const member=await db.from('room_members').select('role').eq('room_id',roomId).eq('user_id',userId).maybeSingle();
  if(!alive.current||current!==ticket.current)return;
  if(member.error){setError('無法確認旅途權限，請重新連線後再試。');setLoaded(false);return}
  if(!member.data){setRows([]);cache(key,[]);setError('已無此旅途的存取權限。');setLoaded(false);return}
  const result=await db.from('trip_documents').select('*').eq('room_id',roomId);
  if(!alive.current||current!==ticket.current)return;
  if(result.error){setError('旅途分頁尚未載入，請確認已執行 013 資料庫設定，或重新連線後再試。');setLoaded(false);return}
  const safe=(result.data||[]).filter(row=>!row.owner_id||row.owner_id===userId);setRows(safe);cache(key,safe);setError('');setLoaded(true);
 },[roomId,userId,key]);
 useEffect(()=>{alive.current=true;void refresh();const sync=()=>{if(document.visibilityState==='visible'&&navigator.onLine)void refresh()};const timer=setInterval(sync,30000);window.addEventListener('online',sync);window.addEventListener('storage',sync);document.addEventListener('visibilitychange',sync);
  const channel=db?.channel(`documents:${roomId}:${userId}`).on('postgres_changes',{event:'*',schema:'public',table:'trip_documents',filter:`room_id=eq.${roomId}`},sync).on('postgres_changes',{event:'*',schema:'public',table:'room_members',filter:`room_id=eq.${roomId}`},sync).subscribe();
  return()=>{alive.current=false;ticket.current++;clearInterval(timer);window.removeEventListener('online',sync);window.removeEventListener('storage',sync);document.removeEventListener('visibilitychange',sync);if(db&&channel)void db.removeChannel(channel)};
 },[refresh,roomId,userId]);
 function accept(saved:TripDocument){ticket.current++;setRows(current=>{const next=[...current.filter(row=>row.id!==saved.id),saved];cache(key,next);return next})}
 async function save(draft:TripDocument){if(!navigator.onLine)throw Error('目前離線，草稿已保留，請連線後儲存。');if(!loaded)throw Error('資料尚未載入，請稍後再試。');let saved:TripDocument;
  if(db){const result=await db.rpc('save_trip_document',{payload:draft,expected_version:draft.version});if(result.error){void refresh();throw result.error}saved=result.data;accept(saved)}
  else{const next=saveLocalDocument(read(key),draft,userId,role!=='viewer');localStorage.setItem(key,JSON.stringify(next));saved=next.find(row=>row.id===draft.id)!;setRows(next)}return saved;
 }
 async function remove(doc:TripDocument){if(db){if(!navigator.onLine)throw Error('編輯需要連線');const result=await db.rpc('delete_trip_document',{document_id:doc.id,expected_version:doc.version});if(result.error){void refresh();throw result.error}accept({...doc,deleted_at:new Date().toISOString(),version:doc.version+1})}else await save({...doc,deleted_at:new Date().toISOString()})}
 async function sources(section:TripSection):Promise<TripDocument[]>{
  if(db){const result=await db.from('trip_documents').select('*').eq('section',section).is('deleted_at',null).order('updated_at',{ascending:false});if(result.error)throw result.error;return result.data||[]}
  const found:TripDocument[]=[];for(let index=0;index<localStorage.length;index++){const k=localStorage.key(index)!;if(k.startsWith(`trip-documents:demo:${userId}:`))found.push(...visibleDocuments(read(k),userId).filter(row=>row.section===section))}return found;
 }
 async function copy(source:TripDocument){if(!navigator.onLine)throw Error('複製需要連線');if(db){const result=await db.rpc('copy_trip_document',{source_id:source.id,target_room:roomId});if(result.error)throw result.error;accept(result.data)}else{const current=visibleDocuments(read(localDocumentKey(source.room_id,userId,false)),userId).find(d=>d.id===source.id);if(!current)throw Error('來源已刪除或無法存取');await save({...current,id:createId(),room_id:roomId,content:copiedContent(current.content),version:0,position:Date.now(),owner_id:source.section==='personal'?userId:null})}}
 return {rows:visibleDocuments(rows,userId),allRows:rows,error,loaded,refresh,save,remove,sources,copy};
}
