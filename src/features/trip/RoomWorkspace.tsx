import React,{useEffect,useRef,useState} from 'react';
import type {Room,Item,Member} from '../../lib/client';
import type {Entry} from '../../lib/segments';
import {sectionNames,type TripSection} from '../../lib/tripDocuments';
import {useTripDocuments} from './useTripDocuments';
import {TripPage} from './TripPage';
import {Lock} from './TripSheet';
import './trip.css';
const RoomOverview=React.lazy(()=>import('../days/RoomOverview').then(module=>({default:module.RoomOverview})));
type Tab='itinerary'|TripSection;
const tabs:Tab[]=['itinerary','tickets','stays','checklists','notes','personal'];
type Props={room:Room;rooms:Room[];items:Item[];entries:Entry[];members:Member[];role:string;userId:string;online:boolean;guest:boolean;onRefresh:()=>Promise<void>};
export function RoomWorkspace(props:Props){
 const {room,userId,role}=props,store=useTripDocuments(room.id,userId,role);
 const [active,setActive]=useState<Tab>('itinerary'),[visited,setVisited]=useState<Tab[]>(['itinerary']);const scroll=useRef<Partial<Record<Tab,number>>>({});
 const tabList=useRef<HTMLDivElement>(null);const [edges,setEdges]=useState({left:false,right:false});
 useEffect(()=>{const node=tabList.current;if(!node)return;let alive=true;const measure=()=>{if(!alive)return;setEdges({left:node.scrollLeft>2,right:node.scrollWidth-node.clientWidth-node.scrollLeft>2})};measure();const observer=new ResizeObserver(measure);observer.observe(node);node.addEventListener('scroll',measure,{passive:true});void document.fonts?.ready.then(measure);return()=>{alive=false;observer.disconnect();node.removeEventListener('scroll',measure)}},[]);
 function select(tab:Tab){if(tab===active)return;scroll.current[active]=window.scrollY;setVisited(current=>current.includes(tab)?current:[...current,tab]);setActive(tab);requestAnimationFrame(()=>{document.getElementById(`tab-${room.id}-${tab}`)?.scrollIntoView({block:'nearest',inline:'nearest'});window.scrollTo({top:scroll.current[tab]??0,behavior:'instant'})})}
 return <div className="trip-workspace"><nav className="trip-tabs" data-fade-left={edges.left} data-fade-right={edges.right} aria-label="旅途分頁"><div ref={tabList} role="tablist" aria-label="旅途內容">{tabs.map((tab,index)=><button key={tab} role="tab" id={`tab-${room.id}-${tab}`} aria-controls={`panel-${room.id}-${tab}`} aria-selected={active===tab} tabIndex={active===tab?0:-1} onClick={()=>select(tab)} onKeyDown={event=>{let next:Tab|undefined;if(event.key==='ArrowRight')next=tabs[(index+1)%tabs.length];if(event.key==='ArrowLeft')next=tabs[(index+tabs.length-1)%tabs.length];if(event.key==='Home')next=tabs[0];if(event.key==='End')next=tabs.at(-1);if(next){event.preventDefault();select(next);document.getElementById(`tab-${room.id}-${next}`)?.focus()}}}>{tab==='personal'&&<Lock/>}{tab==='itinerary'?'每日行程':sectionNames[tab]}</button>)}</div></nav>{store.error&&active!=='itinerary'&&<div className="notice" role="status">{store.error}<button className="quiet" onClick={()=>void store.refresh()}>重試載入</button></div>}{!store.loaded&&!store.error&&active!=='itinerary'&&<p role="status">載入旅途內容…</p>}{visited.map(tab=><div key={tab} role="tabpanel" id={`panel-${room.id}-${tab}`} aria-labelledby={`tab-${room.id}-${tab}`} hidden={active!==tab} className="trip-tab-panel">{tab==='itinerary'?<React.Suspense fallback={<p role="status">載入每日行程…</p>}><RoomOverview room={room} items={props.items} entries={props.entries} members={props.members} role={role} userId={userId} online={props.online} onRefresh={props.onRefresh}/></React.Suspense>:<TripPage section={tab} room={room} rooms={props.rooms} members={props.members} userId={userId} role={role} online={props.online} guest={props.guest} store={store}/>}</div>)}</div>;
}
