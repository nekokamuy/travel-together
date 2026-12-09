import {useEffect,useRef} from 'react';
import type {RoomDay} from '../../lib/day';
import {localDate,weatherPolicy,weatherSummary,type Snapshot} from '../../lib/weather';
export function WeatherPreview({day,snapshot,issue,updating,online,onVisible}:{day:RoomDay;snapshot:Snapshot|null;issue?:string;updating:boolean;online:boolean;onVisible:(date:string,visible:boolean)=>void}){
 const root=useRef<HTMLSpanElement>(null),callback=useRef(onVisible);callback.current=onVisible;
 useEffect(()=>{if(!('IntersectionObserver' in window)){callback.current(day.date,true);return()=>callback.current(day.date,false)}const observer=new IntersectionObserver(entries=>callback.current(day.date,entries.some(e=>e.isIntersecting)),{rootMargin:'100px'});if(root.current)observer.observe(root.current);return()=>{observer.disconnect();callback.current(day.date,false)}},[day.date]);
 const data=snapshot?.data,summary=weatherSummary(data?.code??null),round=(n:number|null)=>n===null?'—':Math.round(n);
 const past=!!day.location&&day.date<localDate(day.location.timezone);
 const policy=day.location?weatherPolicy(day.date,day.location.timezone,snapshot):null;
 const stamp=snapshot?.fetched_at&&day.location?new Intl.DateTimeFormat('zh-TW',{timeZone:day.location.timezone,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(snapshot.fetched_at)):'';
 const state=!day.location?'設定目的地即可查看天氣':past?(data?'保留的最後預報':'沒有保留的預報'):policy==='outside'?'尚未進入預報範圍':!online?'離線快取':issue||(updating?'預報更新中':data?'':'等待取得預報');
 const tooltip=stamp?`${past?'保存的預報，非實測天氣。':'預報資料。'}取得時間：${snapshot?.fetched_at}；目的地時區：${day.location?.timezone}`:undefined;
 return <span className="daily-card-weather" ref={root} title={tooltip}>{data&&<span className="weather-inline-values"><span className="weather-condition"><span aria-hidden="true">{summary.icon}</span> {summary.label}</span><span className="weather-temperature">{round(data.low)}–{round(data.high)}°C</span><span className="weather-rain">降雨 {data.rain===null?'—':round(data.rain)+'%'}</span></span>}<span className="weather-inline-meta">{state&&<span>{state}</span>}{stamp&&<span className="weather-stamp">{past?'保存':'更新'} {stamp}</span>}</span></span>;
}
