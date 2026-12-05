"use client";
import { useEffect,useState,type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { completeAccountSetup } from "@/app/actions/auth";
export function SetPasswordForm(){
  const router=useRouter(); const [ready,setReady]=useState(false); const [password,setPassword]=useState(""); const [confirmation,setConfirmation]=useState("");
  const [status,setStatus]=useState<"checking"|"ready"|"saving"|"done"|"invalid"|"error">("checking");
  useEffect(()=>{let active=true; const supabase=createSupabaseBrowserClient(); void supabase.auth.getUser().then(({data,error})=>{if(!active)return;if(error||!data.user){setStatus("invalid");return;}setReady(true);setStatus("ready");});return()=>{active=false;};},[]);
  async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();if(password.length<12||password.length>1024||password!==confirmation){setStatus("error");return;}setStatus("saving");const supabase=createSupabaseBrowserClient();const {error}=await supabase.auth.updateUser({password});if(error){setStatus("error");return;}const completion=await completeAccountSetup();if(!completion.ok){setStatus("error");return;}setStatus("done");window.setTimeout(()=>router.replace("/workspace"),1200);}
  return <section className="auth-panel" aria-labelledby="password-title"><p className="eyebrow">ACCOUNT SECURITY</p><h1 id="password-title">Set your password</h1>
    {status==="checking"?<p className="auth-intro" role="status">Checking your secure link…</p>:null}
    {status==="invalid"?<div><p className="form-alert" role="alert">This password link is invalid or has expired. Request a new link to continue.</p><p className="auth-footnote"><Link href="/forgot-password">Request a new recovery link</Link></p></div>:null}
    {ready&&status!=="done"?<><p className="auth-intro">Choose a strong password with at least 12 characters.</p><form className="auth-form" onSubmit={submit}><label htmlFor="password">New password</label><input id="password" type="password" autoComplete="new-password" minLength={12} maxLength={1024} required value={password} onChange={e=>setPassword(e.target.value)}/><label htmlFor="confirmation">Confirm new password</label><input id="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={1024} required value={confirmation} onChange={e=>setConfirmation(e.target.value)}/>{status==="error"?<p className="form-alert" role="alert">Check that both passwords match and contain at least 12 characters. If they do, your invitation may have expired or could not be activated; contact an administrator.</p>:null}<button className="primary-button" type="submit" disabled={status==="saving"}>{status==="saving"?"Saving…":"Save password"}</button></form></>:null}
    {status==="done"?<p className="form-notice" role="status">Your password has been updated. Taking you to your workspace…</p>:null}<p className="auth-footnote"><Link href="/login">Return to sign in</Link></p></section>;
}