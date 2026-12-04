import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initialLighting,lightingKey} from '../src/lib/lighting.ts';
test('lighting follows system only before a preference is saved',()=>{assert.equal(initialLighting(undefined,true),'dark');assert.equal(initialLighting(undefined,false),'light');assert.equal(initialLighting({getItem:key=>{assert.equal(key,lightingKey);return 'light'}},true),'light');assert.equal(initialLighting({getItem:()=> 'dark'},false),'dark')});
test('blocked storage and invalid preferences safely fall back to system',()=>{assert.equal(initialLighting({getItem:()=>{throw Error('blocked')}},true),'dark');assert.equal(initialLighting({getItem:()=> 'invalid'},false),'light')});
const css=readFileSync(new URL('../src/styles/paper.css',import.meta.url),'utf8');
const lum=color=>{const v=color.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2]};
for(const [mode,pattern] of [['light',/:root\{([^}]+)\}/],['dark',/:root\[data-lighting=dark\]\{([^}]+)\}/]])test(`${mode} paper palette retains readable text and button contrast`,()=>{const block=css.match(pattern)[1];const tokens=Object.fromEntries([...block.matchAll(/--([\w-]+):(#[0-9a-f]{6})/g)].map(m=>[m[1],m[2]]));for(const [foreground,background] of [['ink','paper'],['ink','surface'],['muted','paper'],['muted','surface'],['accent-ink','accent'],['notice-ink','notice-bg']]){const a=lum(tokens[foreground]),b=lum(tokens[background]);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,`${mode}: ${foreground}/${background}`)}});
