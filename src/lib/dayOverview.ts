export function initialOpenDays(start:string,end:string,today:string,stored:unknown):string[]{
 if(Array.isArray(stored))return [...new Set(stored.filter((value):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&value>=start&&value<=end))];
 if(today>=start&&today<=end)return [today];
 return today<start?[start]:[];
}
export function setDayExpanded(current:string[],date:string,open:boolean):string[]{
 if(current.includes(date)===open)return current;
 return open?[...current,date]:current.filter(d=>d!==date);
}
