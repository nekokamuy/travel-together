export type Lighting = 'light' | 'dark';
export const lightingKey = 'travel-together:lighting';
export function initialLighting(storage: Pick<Storage,'getItem'> | undefined, prefersDark:boolean):Lighting {
 try {const value=storage?.getItem(lightingKey);if(value==='light'||value==='dark')return value;}catch{/* Restricted storage still allows a temporary appearance. */}
 return prefersDark?'dark':'light';
}
