import { useEffect, useState } from 'react';
import { supabase as db } from '../../lib/client';
import type { RoomDay } from '../../lib/day';
export function useRoomDays(roomId:string,userId:string){
 const scope=`daily:${db?'cloud':'demo'}:${userId}:${roomId}`;
 const [days,setDays]=useState<Record<string,RoomDay>>(()=>{try{return JSON.parse(localStorage.getItem(scope)||'{}')}catch{return {}}});
 const [error,setError]=useState('');
 const save=(next:Record<string,RoomDay>)=>{try{localStorage.setItem(scope,JSON.stringify(next))}catch{/* optional offline cache */}};
 useEffect(()=>{let alive=true;const load=async()=>{if(!db||!navigator.onLine||document.visibilityState!=='visible')return;const r=await db.from('room_days').select('*').eq('room_id',roomId);if(!alive)return;if(r.error){setError('每日主題無法載入，請確認已執行 011 資料庫設定。');return}const next=Object.fromEntries((r.data||[]).map(d=>[d.date,d]));setDays(next);save(next);setError('')};void load();const timer=setInterval(()=>void load(),60000);const sync=()=>void load();window.addEventListener('online',sync);document.addEventListener('visibilitychange',sync);const channel=db?.channel(`overview:${roomId}`).on('postgres_changes',{event:'*',schema:'public',table:'room_days',filter:`room_id=eq.${roomId}`},sync).subscribe();return()=>{alive=false;clearInterval(timer);window.removeEventListener('online',sync);document.removeEventListener('visibilitychange',sync);if(channel&&db)void db.removeChannel(channel)}},[roomId,userId]);
 function onSaved(day:RoomDay){setDays(current=>{const next={...current,[day.date]:day};save(next);return next})}
 return {days,error,onSaved};
}
