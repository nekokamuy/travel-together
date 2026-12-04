export const themes = [
 {id:'forest',name:'森林綠',color:'#214d42',soft:'#e1ebe4'},
 {id:'ocean',name:'海洋藍',color:'#245c86',soft:'#e3edf5'},
 {id:'sunset',name:'夕陽橘',color:'#934b24',soft:'#f8e9de'},
 {id:'rose',name:'玫瑰紅',color:'#914459',soft:'#f5e5eb'},
 {id:'lavender',name:'薰衣草紫',color:'#68518f',soft:'#ede8f5'},
 {id:'slate',name:'岩石灰',color:'#4c5b69',soft:'#e8edf1'},
] as const;

export const validHex = (color:string) => /^#[0-9a-f]{6}$/i.test(color);
export const luminance = (color:string) => {const values=color.slice(1).match(/../g)!.map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*values[0]+.7152*values[1]+.0722*values[2]};
export const getTheme = (id?:string) => {
 const preset=themes.find(theme=>theme.id===id);if(preset)return preset;
 if(!id||!validHex(id))return themes[0];
 const color=id.toLowerCase();
 const soft='#'+color.slice(1).match(/../g)!.map(v=>Math.round(parseInt(v,16)*.12+255*.88).toString(16).padStart(2,'0')).join('');
 return {id:color,name:'自訂色',color,soft};
};
export const themeStyle = (id?:string) => {const theme=getTheme(id);const light=luminance(theme.color);return {'--trip-color':theme.color,'--trip-soft':theme.soft,'--trip-ink':light>.179?'#000000':'#ffffff','--trip-text':light>.179?'#203d37':theme.color}};
