import { useEffect, useState } from 'react';
import { initialLighting, lightingKey } from '../lib/lighting';
export function LightingToggle() {
 const [mode,setMode]=useState(()=>initialLighting({getItem:key=>localStorage.getItem(key)},window.matchMedia('(prefers-color-scheme: dark)').matches));
 useEffect(()=>{document.documentElement.dataset.lighting=mode;try{localStorage.setItem(lightingKey,mode)}catch{/* Keep the switch usable with storage disabled. */}document.querySelector('meta[name="theme-color"]')?.setAttribute('content',mode==='dark'?'#262624':'#ece9e1')},[mode]);
 const dark=mode==='dark';
 return <button type="button" role="switch" className="lighting-toggle" aria-label="深色外觀" title={dark?'切換淺色外觀':'切換深色外觀'} aria-checked={dark} onClick={()=>setMode(dark?'light':'dark')}><span className="lighting-track" aria-hidden="true"><span className="lighting-thumb"/><svg className="lighting-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg><svg className="lighting-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M20.5 14A8.7 8.7 0 0 1 10 3.5 8.8 8.8 0 1 0 20.5 14Z"/></svg></span></button>;
}
