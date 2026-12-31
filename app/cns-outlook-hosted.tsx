"use client";
import {useEffect,useState} from "react";
import {request} from "./cns-import";
import {hosted,message} from "./ui";

type Settings={enabled:boolean;ready:boolean;cloudQueue:boolean;autoReady:boolean;sender:string;to:string;cc:string;subject:string;version:number;status:string;pending?:boolean;queuedAt?:string|null;queuedItems?:number;lastSentAt?:string|null;lastReviewAt?:string|null;scheduleWindows?:string[]};
const stamp=(value?:string|null)=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST":"Not recorded";
export function HostedOutlook({revision,notify}:{revision:number;notify:(s:string)=>void}){
  const [config,set]=useState<Settings>(),[error,fail]=useState(""),[busy,wait]=useState(false);
  const [checked,setChecked]=useState(0),[refresh,refreshStatus]=useState(0),[statusError,setStatusError]=useState("");
  useEffect(()=>{
    if(busy)return;
    let live=true,inFlight=false;
    async function check(){
      if(document.hidden||inFlight)return;
      inFlight=true;
      try{
        const value=await request<Settings>({op:"outlookRead"});
        if(live){set(prev=>prev?{...prev,status:value.status,ready:value.ready,cloudQueue:value.cloudQueue,autoReady:value.autoReady,pending:value.pending,queuedAt:value.queuedAt,queuedItems:value.queuedItems,lastSentAt:value.lastSentAt,lastReviewAt:value.lastReviewAt,scheduleWindows:value.scheduleWindows}:value);setChecked(Date.now());setStatusError("");}
      }catch(e){if(live)setStatusError(message(e));}
      finally{inFlight=false;}
    }
    void check();
    const timer=setInterval(check,30000);
    document.addEventListener("visibilitychange",check);
    return ()=>{live=false;clearInterval(timer);document.removeEventListener("visibilitychange",check);};
  },[revision,refresh,busy]);
  return <section className="panel cn-stack cn-mail-settings">
    <h3>Outlook email setup · Auto Mail {config?config.enabled?"ON":"OFF":"Loading…"}</h3>
    {config&&<form className="cn-stack" onSubmit={async e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget);
      const draft={...config,to:String(data.get("to")),cc:String(data.get("cc")),subject:String(data.get("subject")),enabled:data.get("enabled")==="on"};
      if(!confirm(draft.enabled?"Allow automatic billing workbooks from "+config.sender+" to "+draft.to+(draft.cc?" and Cc "+draft.cc:"")+"? Only CNS created after initial setup qualify. Unsent records remain pending when auto mail is off.":"Save settings with automatic sending OFF?"))return;
      wait(true);fail("");
      try{
        const result=await request<Settings>({...draft,op:"outlookSave"});
        set(result);notify("Outlook settings saved. Automatic sending is "+(result.enabled?"on.":"off.")+(!hosted&&result.cloudQueue?" Allow OneDrive to sync the updated draft.":""));
      }catch(e){fail(message(e));}finally{wait(false);}
    }} key={config.version}>
      <p>Automatic and manual delivery share the same pending CNS list and duplicate protection. Only CNS created after initial setup qualify.</p>
      <p>{config.ready?"Sender · "+config.sender:hosted?"Online mail bridge needs activation before sending.":"Server setup required. Configure the OneDrive queue folder and Outlook sender in .env.local."}</p>
      <p>{hosted?`Server delivery windows · ${config.scheduleWindows?.join(" / ")||"17:30–18:00 IST (existing schedule)"}. ${config.scheduleWindows?"Power Automate must permit both windows.":"New schedule awaits mail service migration."} Queued is not proof of delivery.`:config.cloudQueue?"Auto Mail · 5:30–6:00 PM IST. Reports must sync to OneDrive before the scheduled run. Send Mail Now uploads directly to the Outlook queue, without waiting for the scheduler.":"Cloud scheduler not configured. Manual delivery remains available; complete setup before enabling automatic mail."}</p>
      <div className="cn-tools">
        <label>Billing recipients<input name="to" defaultValue={config.to} type="text" inputMode="email" autoComplete="off" placeholder="Separate with commas" maxLength={1000}/></label>
        <label>Cc<input name="cc" inputMode="email" autoComplete="off" placeholder="Separate with commas" defaultValue={config.cc} maxLength={1000}/></label>
        <label>Email subject<input name="subject" readOnly value={config.subject}/><small>Report date and new CNS count are appended automatically.</small></label>
        <label>Auto Mail<select name="enabled" defaultValue={config.enabled?"on":"off"}><option value="off">OFF</option><option value="on" disabled={!config.autoReady}>ON</option></select></label>
        <button disabled={busy||!config.ready} className="primary">Save Outlook settings</button>
      </div>
      <div className="cn-import-quality" aria-live="polite"><strong>Delivery monitoring</strong><span>Last submission · {config.status}</span><span>Queue · {config.pending===undefined?"Status unavailable":config.pending?`${config.queuedItems??"Unknown"} reserved CNS`:"No reserved batch"}</span><span>Queued at · {stamp(config.queuedAt)}</span><span>Last confirmed Outlook flow receipt · {stamp(config.lastSentAt)}</span><span>Last review-required receipt · {stamp(config.lastReviewAt)}</span><small>{checked?"Last checked "+new Date(checked).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",second:"2-digit"})+" IST":"Checking status…"} · Queue submission is not proof of inbox delivery.</small><button type="button" className="outline" disabled={busy} onClick={()=>refreshStatus(n=>n+1)}>Refresh delivery status</button></div>
      <div className="cn-tools"><button type="button" className="outline" disabled={busy||!config.ready||!config.to} onClick={async()=>{
        if(!confirm("Send newly reportable CNS to saved recipients "+config.to+(config.cc?" (Cc "+config.cc+")":"")+"? Unsaved settings will not be used."))return;
        wait(true);fail("");try{const result=await request<{mailNotice?:string}>({op:"outlookSend",version:config.version});notify(result.mailNotice||"Check Outlook submission status.");set(await request<Settings>({op:"outlookRead"}));}catch(e){fail(message(e));}finally{wait(false);}
      }}>{busy?"Please wait…":"Send Mail Now"}</button><small>Manual sending works even when Auto Mail is OFF. Save recipients first. OneDrive sync and Outlook processing still take time; queued is not proof of delivery.</small></div>
    </form>}
    {statusError&&<p role="status">Could not refresh delivery status. <button className="link" onClick={()=>refreshStatus(n=>n+1)}>Retry</button></p>}
    {error&&<p role="alert" className="error">{error}</p>}
  </section>;
}



