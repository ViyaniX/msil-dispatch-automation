"use client";
import {useState} from "react";
import {correctionKey,equivalentField,displayTime,displayDate,type Job} from "../lib/cns-model";
import type {ReviewAction} from "../lib/cns-command";
import type {Save} from "./cns-import";
import {message} from "./ui";

function instruction(field:string){
  if(field==="CNS Number Mismatch"||field==="CNS Date Mismatch")return "Use the CNS correction form below.";
  if(field==="CBU Quantity Mismatch")return "Verify VIN coverage in Monthly Trip Details and the package count in ERP. Reimport the corrected source.";
  if(field==="ERP Customer Code Mismatch"||field==="Consignor Name Mismatch")return "Check the customer mapping and reimport the corrected ERP query.";
  if(field==="Bill Flag Mismatch")return "Verify the billing flag in ERP and the configured billing aliases.";
  return "Check linked trip and ERP source rows. Resolve conflicting or missing records before reconciliation.";
}

export function MismatchReview({j,admin,update,save,close}:{j:Job;admin:boolean;update:boolean;save:Save;close:()=>void}){
  const [actions,set]=useState<ReviewAction[]>([]);
  const [busy,wait]=useState(false),[error,fail]=useState("");
  const differences=j.differences||[];
  const allowed=admin&&j.erp==="Mismatch Found"&&!differences.some(d=>["CNS Number Mismatch","ERP Customer Code Mismatch"].includes(d.field));
  const editable=allowed&&differences.some(d=>correctionKey(d.field,j.code));
  function choose(field:string,action?:ReviewAction["action"],value?:string){
    const rest=actions.filter(a=>a.field!==field);
    set(action?[...rest,{field,action,value}]:rest);
  }
  if(!differences.length&&!j.reviews?.length)return null;
  return <form className="cn-stack cn-review" onSubmit={async e=>{
    e.preventDefault();
    const reason=String(new FormData(e.currentTarget).get("reason")).trim();
    if(!actions.length||reason.length<5){fail("Select a decision and enter at least five characters for the reason.");return;}
    if(!confirm("Confirm changes for "+j.trip+" / "+j.cns+"?\n"+actions.map(a=>a.action+" "+a.field+(a.value?" to "+a.value:"")).join("\n")+"\nReconciliation will run again. Enabled Outlook automation may send eligible matches."))return;
    wait(true);fail("");
    try{await save({op:"review",review:{trip:j.trip,code:j.code,actions},reason});close();}
    catch(err){fail(message(err));}finally{wait(false);}
  }}>
    <h3>{update?"Verify and update mismatches":"Mismatch review"}</h3>
    {j.reviews?.map(r=><p key={r.field}><b>{r.decision==="Approve"?"Approved":"Rejected"} · {r.field}</b> · {r.actor} · {displayTime(r.at)}<br/>{r.system} ↔ {r.erp} · {r.reason}</p>)}
    {editable&&<p>Approve equivalent wording to keep both originals. Reject leaves the mismatch open. Update changes this CNS record only.</p>}
    {differences.map(d=>{
      const column=correctionKey(d.field,j.code),selected=actions.find(a=>a.field===d.field);
      const show=(v:string)=>v&&d.field.includes("Date")?displayDate(v)||v:v||"Missing";
      return <fieldset key={d.field} disabled={busy} className="cn-stack">
        <legend><b>{d.field}</b></legend>
        <div className="cn-fields"><div><small>System value</small><div>{show(d.system)}</div></div><div><small>ERP value</small><div>{show(d.erp)}</div></div></div>
        {allowed&&column?<div className="cn-tools">
          {equivalentField(d.field)&&(["Approve","Reject"] as const).map(action=>
            <button type="button" key={action} disabled={action==="Approve"&&(!d.system||!d.erp)}
              className={selected?.action===action?"primary":"outline"} aria-pressed={selected?.action===action}
              onClick={()=>choose(d.field,selected?.action===action?undefined:action)}>{action}</button>)}
          <button type="button" className={selected?.action==="Update"?"primary":"outline"} aria-pressed={selected?.action==="Update"}
            onClick={()=>choose(d.field,selected?.action==="Update"?undefined:"Update",d.erp||d.system)}>Update field</button>
          {selected?.action==="Update"&&<label>New {d.field.replace(" Mismatch","")}<input type={column==="invoice"?"date":"text"} required maxLength={512}
            value={selected.value||""} onChange={e=>choose(d.field,"Update",e.target.value)}/></label>}
        </div>:<small>{!admin?"Administrator review required.":column?"Resolve the CNS number and customer mapping first.":instruction(d.field)}</small>}
      </fieldset>;
    })}
    {editable&&<>
      <label>Review reason<input name="reason" minLength={5} maxLength={512} required placeholder="Explain the decision or correction"/></label>
      <div><button className="primary" disabled={busy||!actions.length}>Save review ({actions.length})</button></div>
    </>}
    {error&&<p role="alert" className="error">{error}</p>}
  </form>;
}
