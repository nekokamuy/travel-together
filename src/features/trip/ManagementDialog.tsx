import {useEffect,useRef,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {themeStyle} from '../../lib/themes';
import './management.css';
export function ManagementDialog({title,theme,busy,onClose,children,message}:{title:string;theme?:string;busy:boolean;onClose:()=>void;children:ReactNode;message:string}){
 const ref=useRef<HTMLDialogElement>(null),close=useRef(onClose);close.current=onClose;
 useEffect(()=>{const node=ref.current!,previous=document.activeElement as HTMLElement|null,overflow=document.body.style.overflow;node.showModal();document.body.style.overflow='hidden';return()=>{node.close();document.body.style.overflow=overflow;previous?.focus({preventScroll:true})}},[]);
 return createPortal(<dialog ref={ref} className="management-dialog room-theme" style={themeStyle(theme) as React.CSSProperties} aria-label={title} onCancel={event=>{event.preventDefault();if(!busy)close.current()}}><div className="management-dialog-header"><h2>{title}</h2><button type="button" className="quiet" disabled={busy} aria-label={`關閉${title}`} title="關閉" onClick={onClose}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div><div className="management-dialog-content">{message&&<p className="notice" role="status">{message}</p>}{children}</div></dialog>,document.body);
}
