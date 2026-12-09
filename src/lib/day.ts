export type Destination={name:string;latitude:number;longitude:number;timezone:string};
export type RoomDay={room_id:string;date:string;title:string;location:Destination|null;version:number;updated_at?:string};
export function locationKey(location:Destination):string{return `${location.latitude.toFixed(4)},${location.longitude.toFixed(4)},${location.timezone}`}
