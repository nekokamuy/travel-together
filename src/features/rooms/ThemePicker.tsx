import { useState } from 'react';
import { themes, getTheme, validHex, themeStyle } from '../../lib/themes';
import type { CSSProperties } from 'react';
export function ThemePicker({value='forest'}:{value?:string}) {
 const [chosen,setChosen]=useState(value),[hex,setHex]=useState(getTheme(value).color);
 const custom=!themes.some(t=>t.id===chosen);
 return <fieldset className="theme-picker"><legend>旅途主色</legend><input type="hidden" name="theme" value={chosen}/><div className="theme-options">{themes.map(theme=><label key={theme.id} className="theme-option"><input type="radio" name="theme-choice" value={theme.id} checked={chosen===theme.id} onChange={()=>{setChosen(theme.id);setHex(theme.color)}}/><span className="theme-swatch" style={{backgroundColor:theme.color}} aria-hidden="true"/><span>{theme.name}</span></label>)}</div><div className="custom-color"><label>自選顏色<input type="color" aria-label="挑選旅途主色" value={validHex(hex)?hex:'#214d42'} onChange={e=>{setHex(e.target.value);setChosen(e.target.value)}}/></label><label>HEX 色號<input type="text" value={hex} required pattern="#[0-9a-fA-F]{6}" maxLength={7} placeholder="#214d42" spellCheck={false} onChange={e=>{const next=e.target.value;setHex(next);setChosen(next)}}/></label></div><p className="account-help">可點選色盤或輸入六位 HEX 色號，文字顏色會自動調整。</p><div className="theme-preview" style={themeStyle(chosen) as CSSProperties}><span>{custom?'自訂主色':'配色預覽'}</span><strong>下一站，發現新寶藏</strong></div></fieldset>;
}
