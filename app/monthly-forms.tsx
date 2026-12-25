import {useState} from "react";
import {Dialog,message} from "./ui";
import {request,type Save,type Workspace} from "./cns-import";
import {canRecordCns} from "../lib/cns-engine";
import {businessKey,fields,istTimestamp,type Fields,type Log,type State} from "../lib/cns-model";
import type {Command} from "../lib/cns-command";
import {batchesOf,issuesOf,register,type RecordRow,type Review} from "../lib/monthly";

export function useSubmit(save:Save,close?:()=>void){
  const [busy,wait]=useState(false),[error,fail]=useState("");
  async function submit(cmd:Command,question:string){
    if(busy||!window.confirm(question))return;
    wait(true);fail("");
    try{await save(cmd);close?.();}catch(e){fail(message(e));}finally{wait(false);}
  }
  return {submit,busy,feedback:error?<p role="alert" className="error">{error}</p>:busy?<p role="status">Saving…</p>:null};
}
export function BatchList({state,rights,save}:Workspace&{save:Save}){
  const {submit,busy,feedback}=useSubmit(save);
  const items=batchesOf(state).sort((a,b)=>b.version-a.version);
  if(!items.length)return null;
  return <details className="panel mo-batches"><summary>Monthly import batches ({items.length})</summary>{feedback}
    <div className="scroll"><table><thead><tr>{["Period","Source","File","Batch","Rows","Imported by","Time · IST","Status"].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{items.map(b=><tr key={b.id}><td>{b.period}</td><td>{b.source==="IMP-01"?"BID":"TVPB"}</td><td>{b.file}</td><td title={b.id}>{b.id.slice(0,8)}</td><td>{b.count}</td><td>{b.actor}</td><td>{istTimestamp(b.at)}</td>
        <td>{b.rolledBack?"Rolled back":rights.role==="Admin"?<button className="link" disabled={busy} onClick={()=>{
          const reason=prompt("Why should this batch be rolled back?");
          if(reason)void submit({op:"dispatchRollback",batch:b.id,reason},"Withdraw only this batch’s records and proposals? Later changes block rollback.");
        }}>Roll back</button>:"Committed"}</td></tr>)}</tbody></table></div></details>;
}
export function ImportStats({log}:{log:Log}){
  if(!log.reason.startsWith("{"))return null;
  const stats=JSON.parse(log.reason);
  return <div className="mo-info"><b>{stats.period}</b> · {stats.changed} changed · {stats.invalid} invalid · {stats.missing} missing or invalid VIN · {stats.repeated} repeated VIN · {stats.cross} cross-origin · {stats.manual} manually edited
    <div>Find exceptions in Dispatch Data under Dispatch tools → Review changes.</div></div>;
}
type Event={log:Log;before?:{fields?:Fields};after?:{fields?:Fields}};
export function RecordDialog({rows,save,close,editable,state,canCns}:{rows:RecordRow[];save:Save;close:()=>void;editable:boolean;state:State;canCns:boolean}){
  const first=rows[0],one=rows.length===1;
  const selected=new Set(rows.map(r=>r.key));
  const outside=new Set(register(state).filter(r=>!selected.has(r.key)&&!r.e.meta?.hold).map(r=>businessKey(r.cluster,r.trip)));
  const pending=[...new Set(rows.flatMap(r=>r.linked))].filter(j=>canRecordCns(j)&&!outside.has(businessKey(j.origin,j.trip)));
  const [entries,setEntries]=useState<Record<string,Fields>>({});
  const ready=Object.entries(entries).filter(([,v])=>v.cns||v.created);
  const [patch,change]=useState<Fields>({}),[note,setNote]=useState(""),[events,show]=useState<Event[]>(),[error,fail]=useState("");
  const {submit,busy,feedback}=useSubmit(save,close);
  const inputs=["dispatch","remarks","delivery","exception","tripFreight","secondaryFreight","dealer","city","vehicle","consignee","consignor","group","invoice","model","engine","production"];
  const selection=rows.map(({key,version})=>({key,version}));
  async function audit(){
    try{
      const keys=[first.key,...first.linked.map(j=>JSON.stringify([j.trip,j.code])),...issuesOf(state).filter(r=>r.key===first.key).map(r=>r.id)];
      const data=await Promise.all(keys.map(key=>request<{events:Event[]}>({op:"history",key})));
      show(data.flatMap(r=>r.events).sort((a,b)=>b.log.at.localeCompare(a.log.at)));
    }catch(err){fail(message(err));}
  }
  return <Dialog title={one?"Trip "+first.trip+" · "+first.cluster:"Update "+rows.length+" selected records"} close={close}>
    <div className="cn-stack"><p>{rows.map(r=>(r.vin||"Missing VIN")+" · "+r.trip).join(" / ")}</p>
      {one&&<><p>{first.file} · Row {first.line} · {first.month} · {first.status} · Revision {first.version}</p>
        {first.linked.map(j=><small key={j.code}>CNS {j.code||"Unmapped"} · {j.cns||"Pending"} · {j.created} · {j.erp}</small>)}
        <details><summary>Source and audit</summary>
          <p>Batch {first.batch} · {first.createdAt&&istTimestamp(first.createdAt)} IST · {first.createdBy||"Legacy"}</p>
          <div className="scroll"><table><tbody>{first.e.raw?.headers.map((h,i)=><tr key={i}><th>{h}</th><td>{first.e.raw?.values[i]}</td></tr>)}</tbody></table></div>
          <button className="outline" onClick={audit}>View audit history</button>
          {error&&<p role="alert">{error}</p>}
          {events?.map(({log,before,after},i)=><details key={i}><summary>{istTimestamp(log.at)} IST · {log.actor} · {log.source}</summary>
            <p>{log.reason}</p><pre className="mo-raw">{JSON.stringify({before,after},null,2)}</pre></details>)}
        </details></>}
      {canCns&&<details><summary>Record CNS for selected trips ({pending.length} available)</summary>
        <p>All VINs of a requirement must be selected. Enter each issued number and date separately. Blank pairs are skipped.</p>
        {pending.map(j=>{
          const key=businessKey(j.trip,j.code);
          return <div key={key} className="cn-tools"><b>Trip {j.trip} · {j.code||j.origin} · {j.quantity} CBUs</b>
            <label>CNS number<input value={entries[key]?.cns||""} onChange={e=>setEntries({...entries,[key]:{...entries[key],cns:e.target.value}})}/></label>
            <label>CNS date<input type="date" value={entries[key]?.created||""} onChange={e=>setEntries({...entries,[key]:{...entries[key],created:e.target.value}})}/></label></div>;
        })}
        {!!pending.length&&<button className="primary" disabled={busy||!ready.length||ready.some(([,v])=>!v.cns||!v.created)} onClick={()=>{
          const updates=ready.map(([key,v],i)=>{const [trip,code]=JSON.parse(key);return {line:i+1,fields:{trip,code,cns:v.cns,created:v.created}};});
          void submit({op:"manual",rows:updates},"Record the following CNS entries?\\n"+updates.map(({fields:f})=>[f.trip,f.code,f.cns,f.created].join(" · ")).join("\\n"));
        }}>Save CNS entries</button>}
        {!editable&&feedback}
      </details>}
      {editable&&<><p>Enter only the changes to apply. Saving a dispatch date confirms it for each selected VIN. Use CNS Management to record numbers against the correct requirement.</p>
        <div className="cn-fields">{inputs.map(k=><label key={k}>{k==="dispatch"?"Confirm dispatch date":fields["IMP-01"][k]}
          <input type={["dispatch","invoice","delivery"].includes(k)?"date":"text"} placeholder={one?first.e.fields[k]:"Unchanged"} value={patch[k]||""}
            onChange={e=>change({...patch,[k]:e.target.value})}/></label>)}</div>
        {one&&first.dispatch&&!first.confirmed&&<button className="link" onClick={()=>change({...patch,dispatch:first.dispatch})}>Use {first.dispatch} for confirmation</button>}
        <label>Reason for update<input value={note} onChange={e=>setNote(e.target.value)}/></label>
        {feedback}<div><button className="primary" disabled={busy||note.trim().length<4||!Object.values(patch).some(Boolean)} onClick={()=>{
          const values=Object.fromEntries(Object.entries(patch).filter(([,v])=>v));
          void submit({op:"dispatchEdit",reason:note,selection,patch:values},"Update "+rows.length+" selected rows?\n"+Object.entries(values).map(([k,v])=>fields["IMP-01"][k]+" → "+v).join("\n"));
        }}>Save selected changes</button></div></>}
    </div>
  </Dialog>;
}
export function ReviewDialog({item,state,save,close,editable}:{item:Review;state:State;save:Save;close:()=>void;editable:boolean}){
  const {submit,busy,feedback}=useSubmit(save,close);
  const [note,setNote]=useState(""),[value,setValue]=useState(item.incoming);
  const source=state.rows[item.key],current=source?.fields[item.field]||"",batch=state.work?.[item.batch];
  const act=(decision:Command["decision"])=>submit({op:"dispatchReview",reviewId:item.id,reason:note,value,decision},
    "Set this field to "+decision+"? "+(decision==="corrected"?value:decision==="approved"?item.incoming:""));
  return <Dialog title={"Review and update · "+(fields["IMP-01"][item.field]||item.field)} close={close}>
    <div className="cn-stack">
      <p>{item.reason} · {item.status} · Trip {source?.fields.trip} · {source?.fields.vin||"Missing VIN"}</p>
      <small>{batch?.kind==="batch"?batch.file:""} · Batch {item.batch} · Row {item.line}</small>
      <dl className="cn-detail">{Object.entries({"Stored at import":item.before,"Current value":current,"Imported value":item.incoming,"Raw source":item.raw,"Last reviewer note":item.note}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||"—"}</dd></div>)}</dl>
      {item.decision&&<p>Decision · {item.decision} · {item.value} · {item.actor}</p>}
      {editable&&item.status!=="resolved"&&<>
        {!item.decision&&<label>Corrected value<input value={value} onChange={e=>setValue(e.target.value)}/></label>}
        <label>Reviewer note<input value={note} onChange={e=>setNote(e.target.value)}/></label>
        {item.status==="pending"&&<button className="outline" disabled={busy} onClick={()=>act("under_review")}>Start review</button>}
        <fieldset disabled={busy||note.trim().length<4} className="cn-tools">{item.decision?
          <button className="primary" onClick={()=>act("resolved")}>Resolve mismatch</button>:<>
            <button className="primary" onClick={()=>act("approved")}>Accept field</button>
            <button className="outline" onClick={()=>act("corrected")}>Confirm correction</button>
            <button className="outline" onClick={()=>act("rejected")}>Reject field</button></>}</fieldset>
        {source?.meta?.hold&&<small>Rejecting a required field keeps this new row out of the register after resolution.</small>}
        {feedback}</>}
    </div></Dialog>;
}
