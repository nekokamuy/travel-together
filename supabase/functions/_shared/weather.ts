export type DailyWeather={code:number|null;low:number|null;high:number|null;rain:number|null};
export type Snapshot={room_id:string;date:string;location_key:string;data:DailyWeather|null;fetched_at:string|null;refresh_started_at?:string|null};
export function localDate(timezone:string,now:Date=new Date()):string {const parts=new Intl.DateTimeFormat('en-US',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);const get=(type:string)=>parts.find(p=>p.type===type)!.value;return `${get('year')}-${get('month')}-${get('day')}`}
export function plusDays(date:string,days:number):string{const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)}
export function weatherPolicy(date:string,timezone:string,cached:Snapshot|null,now:Date=new Date(),force=false):'past'|'outside'|'fresh'|'refresh'{const today=localDate(timezone,now);if(date<today)return 'past';if(date>plusDays(today,15))return 'outside';const hours=date<=plusDays(today,1)?1:3;const age=now.getTime()-Date.parse(cached?.fetched_at||'');if(cached?.data&&Number.isFinite(age)&&age>=0&&age<(force?60000:hours*3600000))return 'fresh';return 'refresh'}
export function weatherSummary(code:number|null):{icon:string;label:string}{if(code===0)return {icon:'☀',label:'晴朗'};if(code!==null&&code<=3)return {icon:'☁',label:code===1?'大致晴朗':'多雲'};if(code===45||code===48)return {icon:'≋',label:'有霧'};if(code!==null&&code>=95)return {icon:'⛈',label:'雷雨'};if(code!==null&&([71,73,75,77,85,86].includes(code)))return {icon:'❄',label:'降雪'};if(code!==null&&code>=51)return {icon:'☂',label:'降雨'};return {icon:'—',label:'暫無天氣資料'}}

export function parseForecast(value:unknown):Map<string,DailyWeather>{
 const d=(value as {daily?:Record<string,unknown>})?.daily;
 const fields=['weather_code','temperature_2m_min','temperature_2m_max','precipitation_probability_max'];
 if(!d||!Array.isArray(d.time)||!d.time.length||fields.some(key=>!Array.isArray(d[key])||(d[key] as unknown[]).length!== (d.time as unknown[]).length))throw Error('天氣服務回傳格式不正確');
 const n=(key:string,i:number)=>{const v=(d[key] as unknown[])[i];return typeof v==='number'&&Number.isFinite(v)?v:null};
 const result=new Map<string,DailyWeather>();
 d.time.forEach((date:unknown,i:number)=>{if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('天氣服務回傳日期不正確');const row={code:n('weather_code',i),low:n('temperature_2m_min',i),high:n('temperature_2m_max',i),rain:n('precipitation_probability_max',i)};if(Object.values(row).some(v=>v!==null))result.set(date,row)});
 return result;
}
