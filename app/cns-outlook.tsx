"use client";
import {useEffect,useState} from "react";
import {request} from "./cns-import";
import {hosted,message} from "./ui";

type Settings={enabled:boolean;ready:boolean;sender:string;to:string;cc:string;subject:string;version:number;status:string};
export function Outlook({revision,notify}:{revision:number;notify:(s:string)=>void}){
  const [config,set]=useState<Settings>(),[error,fail]=useState(""),[busy,wait]=useState(false);
  useEffect(()=>{
    if(hosted)return;
    let live=true;
    request<Settings>({op:"outlookRead"}).then(value=>{
      if(live)set(prev=>prev?{...prev,status:value.status}:value);
    }).catch(e=>{if(live)fail(message(e));});
    return ()=>{live=false;};
  },[revision]);
  if(hosted)return <p>Automatic Outlook delivery requires the local server.</p>;
  return <details className="panel cn-stack">
    <summary>Outlook auto-mail · {config?.enabled?"Enabled":"Off"}</summary>
    {config&&<form className="cn-stack" onSubmit={async e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget);
      const draft={...config,to:String(data.get("to")),cc:String(data.get("cc")),subject:String(data.get("subject")),enabled:data.has("enabled")};
      if(!confirm(draft.enabled?"Allow automatic billing workbooks from "+config.sender+" to "+draft.to+(draft.cc?" and Cc "+draft.cc:"")+"? Only CNS created after this save qualify. Earlier pending items are excluded.":"Save settings with automatic sending OFF?"))return;
      wait(true);fail("");
      try{
        const result=await request<Settings>({...draft,op:"outlookSave"});
        set(result);notify("Outlook settings saved. Automatic sending is "+(result.enabled?"on.":"off."));
      }catch(e){fail(message(e));}finally{wait(false);}
    }} key={config.version}>
      <p>One workbook per update for newly created CNS once ERP matches. Saving starts a new eligibility period. Earlier entries are excluded.</p>
      <p>{config.ready?"Sender · "+config.sender:"Server setup required. Configure Microsoft Graph credentials and the Outlook sender in .env.local."}</p>
      <div className="cn-tools">
        <label>Billing recipients<input name="to" defaultValue={config.to} placeholder="Separate with commas" maxLength={1000}/></label>
        <label>Cc<input name="cc" defaultValue={config.cc} maxLength={1000}/></label>
        <label>Subject<input required name="subject" maxLength={150} defaultValue={config.subject}/></label>
        <label className="cn-check"><input type="checkbox" name="enabled" disabled={!config.ready} defaultChecked={config.enabled&&config.ready}/>Enable automatic sending</label>
        <button disabled={busy} className="primary">Save Outlook settings</button>
      </div>
      <p>Last submission · {config.status}</p>
    </form>}
    {error&&<p role="alert" className="error">{error}</p>}
  </details>;
}
