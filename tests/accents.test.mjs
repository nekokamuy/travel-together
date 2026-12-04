import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('../src/styles/journal-accents.css',import.meta.url),'utf8');
const lum=color=>{const v=color.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2]};
const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
for(const [mode,pattern] of [['light',/:root\{([^}]+)\}/],['dark',/:root\[data-lighting=dark\]\{([^}]+)\}/]]){
 test(`${mode} accent buttons and category tabs keep readable contrast`,()=>{const block=css.match(pattern)[1];const tokens=Object.fromEntries([...block.matchAll(/--([\w-]+):(#[0-9a-f]{6})/g)].map(m=>[m[1],m[2]]));for(const [fg,bg] of [['accent-ink','accent'],['coral-ink','coral']])assert.ok(contrast(tokens[fg],tokens[bg])>=4.5,`${fg}/${bg}`);for(const category of ['sight','food','transit','stay','other'])assert.ok(contrast(mode==='dark'?'#e3e3e3':'#303030',tokens[`category-${category}`])>=4.5,category)});
}
