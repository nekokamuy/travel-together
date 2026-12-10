import {localDate} from '../../supabase/functions/_shared/weather.ts';
const dayNumber=(date:string)=>Date.parse(date+'T00:00:00Z')/86400000;
export function tripCountdown(start:string,end:string,timezone:string,now=new Date()){
 const today=localDate(timezone,now),elapsed=dayNumber(today)-dayNumber(start),total=dayNumber(end)-dayNumber(start)+1;
 if(elapsed<0)return {label:'距離出發',value:-elapsed,unit:'天',detail:'下一段尋寶，即將展開',state:'upcoming'};
 if(today<=end)return {label:'旅途進行中',value:elapsed+1,unit:'天',detail:`第 ${elapsed+1} 天，共 ${total} 天`,state:'ongoing'};
 return {label:'旅途已結束',value:dayNumber(today)-dayNumber(end),unit:'天',detail:'沿途的寶藏，留在手札裡',state:'finished'};
}
