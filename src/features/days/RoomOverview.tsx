import {ItinerarySegments} from '../itinerary/ItinerarySegments';
import type {Entry} from '../../lib/segments';
import { useRoomWeather } from './useRoomWeather';
import { WeatherPreview } from './WeatherPreview';
import React,{ useEffect, useState } from 'react';
import {dates,sorted,type Room,type Item,type Member} from '../../lib/client';

import {localDate,weatherPolicy} from '../../lib/weather';
import {initialOpenDays,setDayExpanded} from '../../lib/dayOverview';
import type {RoomDay} from '../../lib/day';
import {useRoomDays} from './useRoomDays';
import './overview.css';
const DayPanel=React.lazy(()=>import('./DayPanel').then(module=>({default:module.DayPanel})));
type Props={room:Room;items:Item[];members:Member[];role:string;userId:string;online:boolean;entries:Entry[];onRefresh:()=>Promise<void>};
function DaySettings({room,date,role,userId,online,dayData,onSaved}:{room:Room;date:string;role:string;userId:string;online:boolean;dayData:RoomDay;onSaved:(day:RoomDay)=>void}){
 return <React.Suspense fallback={<p role="status">載入當日設定…</p>}><DayPanel room={room} date={date} role={role} userId={userId} online={online} dayData={dayData} onSaved={onSaved}/></React.Suspense>;
}

export function RoomOverview({room,items,members,role,userId,online,entries:children,onRefresh}:Props){
 const {days,error,onSaved}=useRoomDays(room.id,userId);const allDates=dates(room.start_date,room.end_date);const today=localDate(room.timezone);
 const [visibleDates,setVisibleDates]=useState<string[]>([]);
 const weather=useRoomWeather(room,days,userId,online,visibleDates);
 const onVisible=(date:string,visible:boolean)=>setVisibleDates(current=>setDayExpanded(current,date,visible));
 const storageKey=`expanded-days:${userId}:${room.id}`;

 const [expanded,setExpanded]=useState<string[]>(()=>{let stored:unknown;try{stored=JSON.parse(sessionStorage.getItem(storageKey)||'null')}catch{/* use defaults */}return initialOpenDays(room.start_date,room.end_date,today,stored)});
 useEffect(()=>{setExpanded(current=>initialOpenDays(room.start_date,room.end_date,today,current))},[room.start_date,room.end_date]);
 useEffect(()=>{try{sessionStorage.setItem(storageKey,JSON.stringify(expanded))}catch{/* keep state for this page */}},[expanded,storageKey]);
 function jumpToday(){setExpanded(current=>setDayExpanded(current,today,true));requestAnimationFrame(()=>document.getElementById(`day-${room.id}-${today}`)?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'}))}
 return <section className="daily-overview" aria-label="每日行程總覽"><div className="overview-toolbar"><div className="overview-title"><div className="eyebrow">TRIP JOURNAL</div><h2>每日行程</h2></div><div>{allDates.includes(today)&&<button className="quiet" onClick={jumpToday}>跳到今天</button>}<button className="quiet" onClick={()=>setExpanded(allDates)}>全部展開</button><button className="quiet" onClick={()=>setExpanded([])}>全部收合</button></div></div>{error&&<p className="notice" role="status">{error}</p>}<div className="daily-cards">{allDates.map((date,index)=>{const data=days[date]||{room_id:room.id,date,title:'',location:null,version:1};const entries=sorted(items.filter(item=>item.date===date));const isToday=date===today;return <details className={`daily-card${isToday?' is-today':''}`} id={`day-${room.id}-${date}`} key={date} open={expanded.includes(date)} onToggle={event=>{const open=event.currentTarget.open;setExpanded(current=>setDayExpanded(current,date,open))}}><summary><span className="daily-card-date"><time dateTime={date}>{date.slice(5).replace('-','/')}</time><span>{['週日','週一','週二','週三','週四','週五','週六'][new Date(date+'T00:00:00Z').getUTCDay()]}</span>{isToday&&<span className="daily-today">今天</span>}<WeatherPreview day={data} snapshot={weather.snapshotFor(data,weather.snapshots)} issue={weather.issues[date]} updating={weather.updating.includes(date)} online={online} onVisible={onVisible}/></span><span className="daily-card-copy"><strong><span className="daily-number">DAY {index+1}</span>{data.title||'尚未設定當日主題'}</strong><span className="daily-card-place">{data.location?.name||'尚未設定目的地'}</span><span className="daily-card-count">{entries.length} 組行程 · {children.filter(e=>entries.some(s=>s.id===e.item_id)).length} 個項目</span></span><svg className="daily-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>{expanded.includes(date)&&<div className="daily-card-content"><div className="daily-detail-actions"><DaySettings room={room} date={date} role={role} userId={userId} online={online} dayData={data} onSaved={onSaved}/>{data.location&&date>=localDate(data.location.timezone)&&weatherPolicy(date,data.location.timezone,weather.snapshotFor(data,weather.snapshots))!=='outside'&&<button className="quiet" title="每分鐘最多手動更新一次" disabled={!online||weather.updating.length>0||weatherPolicy(date,data.location.timezone,weather.snapshotFor(data,weather.snapshots),new Date(),true)==='fresh'} onClick={()=>void weather.refresh(date)}>更新天氣</button>}</div><ItinerarySegments room={room} date={date} items={items} entries={children} members={members} role={role} userId={userId} online={online} onRefresh={onRefresh}/></div>}</details>})}</div></section>;
}
