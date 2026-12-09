import {locationKey,type RoomDay} from './day.ts';
import {weatherPolicy,type Snapshot} from './weather.ts';
export function snapshotFor(day:RoomDay,snapshots:Record<string,Snapshot>):Snapshot|null {
 const cached=snapshots[day.date];return day.location&&cached?.location_key===locationKey(day.location)?cached:null;
}
export function weatherGroups(days:Record<string,RoomDay>,snapshots:Record<string,Snapshot>,visible:string[],now=new Date(),forceDate?:string):{key:string;dates:string[]}[]{
 const groups=new Map<string,string[]>();
 const candidates=[...new Set(forceDate?[forceDate,...visible]:visible)];
 for(const date of candidates){const day=days[date];if(!day?.location)continue;if(weatherPolicy(date,day.location.timezone,snapshotFor(day,snapshots),now,date===forceDate)!=='refresh')continue;const key=locationKey(day.location);groups.set(key,[...(groups.get(key)||[]),date])}
 return [...groups].map(([key,dates])=>({key,dates}));
}
