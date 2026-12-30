"use client";
import {useEffect,useState} from "react";
import {request} from "./cns-import";
import {hosted,message} from "./ui";
import {HostedOutlook} from "./cns-outlook-hosted";

type Settings={enabled:boolean;ready:boolean;cloudQueue:boolean;autoReady:boolean;sender:string;to:string;cc:string;bcc:string;subject:string;version:number;status:string};
export function Outlook(props:{revision:number;notify:(s:string)=>void}){
  return hosted?<HostedOutlook {...props}/>:<LocalOutlook {...props}/>;
}
function LocalOutlook({revision,notify}:{revision:number;notify:(s:string)=>void}){
  const [config,set]=useState<Settings>(),[error,fail]=useState(""),[busy,wait]=useState(false);
  useEffect(()=>{
    let live=true;
    request<Settings>({op:"outlookRead"}).then(value=>{
      if(live)set(prev=>prev?{...prev,status:value.status,ready:value.ready,cloudQueue:value.cloudQueue,autoReady:value.autoReady}:value);
    }).catch(e=>{if(live)fail(message(e));});
    return ()=>{live=false;};
  },[revision]);
  return <section className="panel cn-stack mail-settings">
    <div className="mail-heading"><h3>Outlook email setup</h3>
      {config?<span className="badge" data-enabled={config.enabled}>Auto Mail {config.enabled?"ON":"OFF"}</span>:!error&&<small role="status">Loading settings…</small>}</div>
    {config&&<form className="cn-stack" onSubmit={async e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget);
      const draft={...config,to:String(data.get("to")),cc:String(data.get("cc")),bcc:String(data.get("bcc")),subject:String(data.get("subject")),enabled:data.get("enabled")==="on"};
      if(!confirm(draft.enabled?"Allow automatic billing workbooks from "+config.sender+" to "+draft.to+(draft.cc?" and Cc "+draft.cc:"")+(draft.bcc?" and Bcc "+draft.bcc:"")+"? Only CNS created after initial setup qualify. Unsent records remain pending when auto mail is off.":"Save settings with automatic sending OFF?"))return;
      wait(true);fail("");
      try{
        const result=await request<Settings>({...draft,op:"outlookSave"});
        set(result);notify("Outlook settings saved. Automatic sending is "+(result.enabled?"on.":"off.")+(result.cloudQueue?" Allow OneDrive to sync the updated draft.":""));
      }catch(e){fail(message(e));}finally{wait(false);}
    }} key={config.version}>
      <div className="mail-routing">
        <div><small>Sender</small><strong>{config.ready?config.sender:"Setup required"}</strong>
          {!config.ready&&<p>Configure the OneDrive folder and sender in .env.local.</p>}</div>
        <div><small>Automatic delivery window</small><strong>{config.cloudQueue?"5:30–6:00 PM IST":"Scheduler unavailable"}</strong>
          {config.cloudQueue&&<p>Reports must sync to OneDrive before the scheduled run.</p>}</div>
      </div>
      <div className="cn-tools mail-fields">
        <label>Billing recipients<input name="to" defaultValue={config.to} placeholder="Separate with commas" maxLength={1000}/></label>
        <label>Cc<input name="cc" placeholder="Separate with commas" defaultValue={config.cc} maxLength={1000}/></label>
        <label>Bcc<input name="bcc" placeholder="Separate with commas" defaultValue={config.bcc??""} maxLength={1000} aria-describedby="bcc-help"/></label>
        <small id="bcc-help">Bcc addresses are hidden from other recipients. Use up to 30 recipients across all fields.
          {config.bcc&&" Saved Bcc recipients are included in both delivery modes."}
          {config.ready&&config.sender&&" If using OneDrive, verify the Power Automate Bcc mapping before sending."}</small>
        <label>Email subject<input name="subject" readOnly value={config.subject}/><small>Report date and new CNS count are appended automatically.</small></label>
        <label>Auto Mail<select name="enabled" defaultValue={config.enabled?"on":"off"}><option value="off">OFF</option><option value="on" disabled={!config.autoReady}>ON</option></select></label>
        <button disabled={busy} className="primary">Save Outlook settings</button>
      </div>
      <div className="mail-last"><small>Last submission</small><strong>{config.status||"No submission recorded"}</strong></div>
      <h3>Manual delivery</h3>
      <div className="cn-tools"><button type="button" className="outline" disabled={busy||!config.ready||!config.to} onClick={async()=>{
        if(!confirm("Send newly reportable CNS to saved recipients "+config.to+(config.cc?" (Cc "+config.cc+")":"")+(config.bcc?" (Bcc "+config.bcc+")":"")+"? Unsaved settings will not be used."))return;
        wait(true);fail("");try{const result=await request<{mailNotice?:string}>({op:"outlookSend",version:config.version});notify(result.mailNotice||"Check Outlook submission status.");set(await request<Settings>({op:"outlookRead"}));}catch(e){fail(message(e));}finally{wait(false);}
      }}>{busy?"Please wait…":"Send Mail Now"}</button><small>Uses saved recipients, even with Auto Mail off. Both modes share the same pending list and duplicate checks. Only CNS created after setup qualify. A queued request does not confirm delivery.</small></div>
    </form>}
    {error&&<p role="alert" className="error">{error}</p>}
  </section>;
}
