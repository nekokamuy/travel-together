import { createClient } from 'npm:@supabase/supabase-js@2.89.0';
import { parseForecast, weatherPolicy } from '../_shared/weather.ts';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async request=>{
 if(request.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 try {
  const authorization=request.headers.get('Authorization');if(!authorization?.startsWith('Bearer '))return json({error:'請先登入'},401);
  const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const client=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
  const {data:auth,error:authError}=await client.auth.getUser(authorization.slice(7));if(authError||!auth.user)return json({error:'登入已失效'},401);
  const body=await request.json();if(typeof body.room_id!=='string'||typeof body.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(body.date))return json({error:'查詢格式不正確'},400);
  const {data:day,error}=await client.from('room_days').select('*').eq('room_id',body.room_id).eq('date',body.date).single();
  if(error||!day)return json({error:'沒有此每日行程的存取權'},403);
  if(!day.location)return json({status:'no-location',snapshot:null});
  const loc=day.location,key=`${Number(loc.latitude).toFixed(4)},${Number(loc.longitude).toFixed(4)},${loc.timezone}`;
  const read=async()=>{const r=await client.from('room_day_weather').select('*').eq('room_id',body.room_id).eq('date',body.date).eq('location_key',key).maybeSingle();if(r.error)throw r.error;return r.data};
  const cached=await read(),policy=weatherPolicy(day.date,loc.timezone,cached,new Date(),body.force===true);
  if(policy!=='refresh')return json({status:policy,snapshot:cached});
  const admin=createClient(url,service,{auth:{persistSession:false}});
  const {data:claimed,error:claimError}=await admin.rpc('claim_day_weather',{target_room:body.room_id,target_date:body.date,expected_location:loc,cache_key:key,force_refresh:body.force===true});
  if(claimError)throw claimError;if(!claimed)return json({status:'pending',snapshot:await read()});
  try {
   const api=new URL('https://api.open-meteo.com/v1/forecast');
   api.search=new URLSearchParams({latitude:String(loc.latitude),longitude:String(loc.longitude),timezone:loc.timezone,forecast_days:'16',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'}).toString();
   const response=await fetch(api,{signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error('天氣服務暫時無法使用');
   const forecasts=parseForecast(await response.json());
   // One provider response fills all configured dates at this destination for the room.
   const candidates=await client.from('room_days').select('*').eq('room_id',body.room_id);
   if(candidates.error)throw candidates.error;
   for(const candidate of candidates.data||[]){const place=candidate.location;if(!place)continue;const candidateKey=`${Number(place.latitude).toFixed(4)},${Number(place.longitude).toFixed(4)},${place.timezone}`;
    const forecast=forecasts.get(candidate.date);if(candidateKey!==key||!forecast)continue;
    const r=await admin.rpc('store_day_weather',{target_room:body.room_id,target_date:candidate.date,expected_location:place,cache_key:key,forecast});if(r.error)throw r.error;
   }
   return json({status:forecasts.has(day.date)?'updated':'unavailable',snapshot:await read()});
  }catch{ // Keep last successful forecast. Lease expiry permits a later retry.
   return json({status:'error',message:'天氣暫時無法更新，保留上次預報。',snapshot:await read()});
  }
 }catch{return json({error:'天氣查詢失敗，請稍後再試'},500)}
});
