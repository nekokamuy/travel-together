export const themes = [
 {id:'forest',name:'霧森綠',color:'#626e63',soft:'#e6e9e3'},
 {id:'ocean',name:'霧海藍',color:'#64717b',soft:'#e6e9ec'},
 {id:'sunset',name:'淺陶棕',color:'#81705f',soft:'#ece7e1'},
 {id:'rose',name:'乾燥玫',color:'#806b70',soft:'#ece5e7'},
 {id:'lavender',name:'灰薰紫',color:'#726c80',soft:'#e9e6ed'},
 {id:'slate',name:'石墨灰',color:'#6b7073',soft:'#e7e8e9'},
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
export const themeStyle = (id?:string) => {const theme=getTheme(id);const light=luminance(theme.color);return {'--trip-color':theme.color,'--trip-soft':theme.soft,'--trip-ink':light>.179?'#000000':'#ffffff','--trip-text':'#383838'}};
