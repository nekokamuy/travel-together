import { useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
export const displayName = (user: User) => String(user.user_metadata?.nickname || '已登入');
export function UserMenu({user,onProfile,onHome,onLogout}:{user:User;onProfile:()=>void;onHome:()=>void;onLogout:()=>void}) {
 const [open,setOpen]=useState(false);const root=useRef<HTMLDivElement>(null);const trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false)};const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&open){setOpen(false);trigger.current?.focus()}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)}},[open]);
 const select=(fn:()=>void)=>{setOpen(false);fn()};
 return <div className="user-menu" ref={root}><button type="button" className="user-trigger" ref={trigger} aria-label={`帳號選單，${displayName(user)}，已登入`} aria-expanded={open} aria-controls="account-options" onClick={()=>setOpen(!open)}><svg className="user-menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span className="user-name">{displayName(user)}</span></button>{open&&<nav id="account-options" className="user-options" aria-label="帳號選單"><div className="user-summary"><strong>{displayName(user)}</strong><small>已登入</small></div><button onClick={()=>select(onHome)}>我的旅途</button><button onClick={()=>select(onProfile)}>個人設定</button><button className="danger" onClick={()=>select(onLogout)}>登出</button></nav>}</div>;
}
