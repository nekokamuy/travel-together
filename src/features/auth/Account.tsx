import { useState, type FormEvent } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';

type Props = { client: SupabaseClient | null; user: User | null; ready: boolean; online: boolean; onUser: (user: User) => void; onMessage: (message: string) => void; onCreate: () => void; onHome: () => void };
export function Account({client,user,ready,online,onUser,onMessage,onHome}:Props) {
 const [mode,setMode]=useState<'login'|'signup'>('signup');
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 async function submit(event:FormEvent<HTMLFormElement>) {
  event.preventDefault();if(!client)return onMessage('請先設定 Supabase。');
  const form=event.currentTarget;const fields=new FormData(form);
  const email=String(fields.get('email')).trim();const password=String(fields.get('password'));
  if(mode==='signup'&&password!==fields.get('confirm'))return setNotice('兩次密碼輸入不一致。');
  setBusy(true);setNotice('');
  try {
   if(mode==='login') {
    const result=await client.auth.signInWithPassword({email,password});if(result.error)throw result.error;
    onUser(result.data.user);onMessage('已登入，可以建立旅途。');onHome();
   } else {
    // Create a separate email account: anonymous identity linking requires email verification.
    const result=await client.auth.signUp({email,password,options:{emailRedirectTo:location.origin+location.pathname}});if(result.error)throw result.error;
    if(result.data.session){onUser(result.data.session.user);onMessage('帳號已建立，可以建立旅途。');form.reset();onHome()}
    else setNotice('尚未取得登入狀態。若帳號已存在，請改用登入；若需要驗證信，請確認測試專案已關閉 Confirm Email。');
   }
  } catch(error) {
   const message=(error as {message?:string}).message||String(error);
   setNotice(/email rate limit exceeded/i.test(message)?'註冊仍觸發寄信限制，請確認 Supabase 的 Confirm Email 已關閉。':/invalid login credentials/i.test(message)?'Email 或密碼不正確。之前只用驗證連結的帳號可能尚未設定密碼。':message);
  } finally {setBusy(false)}
 }
  return <section className="panel account-panel"><h1>讓旅途跟著你。</h1><p>Email 與密碼登入帳號，朋友仍可用訪客身分加入。</p><><div className="account-tabs" role="group" aria-label="帳號操作"><button type="button" aria-pressed={mode==='signup'} className={mode==='signup'?'':'secondary'} onClick={()=>{setMode('signup');setNotice('')}}>註冊帳號</button><button type="button" aria-pressed={mode==='login'} className={mode==='login'?'':'secondary'} onClick={()=>{setMode('login');setNotice('')}}>登入</button></div>{mode==='signup'&&user?.is_anonymous&&<p className="account-help">註冊會建立獨立的 Email 帳號，原訪客的成員資格不會自動轉移；如需保留同一旅途，請以邀請代碼重新申請加入。</p>}<form key={mode} onSubmit={submit}><label>Email<input name="email" type="email" required autoComplete="email"/></label><label>密碼{mode==='signup'?'（至少 8 碼）':''}<input name="password" type="password" required minLength={mode==='signup'?8:undefined} autoComplete={mode==='signup'?'new-password':'current-password'}/></label>{mode==='signup'&&<label>確認密碼<input name="confirm" type="password" required minLength={8} autoComplete="new-password"/></label>}<button disabled={!ready||!online||busy}>{busy?'處理中…':mode==='signup'?'建立帳號':'登入帳號'}</button></form></>{notice&&<div className="notice" role="status">{notice}</div>}</section>;
}
