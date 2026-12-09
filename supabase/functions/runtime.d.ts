// Runtime declarations for local TypeScript checking; deployed runtime is Supabase Deno.
declare namespace Deno {
 const env: {get(name:string):string|undefined};
 function serve(handler:(request:Request)=>Response|Promise<Response>):unknown;
}
