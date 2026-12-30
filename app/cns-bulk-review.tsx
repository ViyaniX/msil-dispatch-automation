"use client";
import {useMemo,useState} from "react";
import {canApproveMismatchField,bulkApprovalLimit,type Job} from "../lib/cns-model";
import type {FieldApprovalItem} from "../lib/cns-command";
import type {Save} from "./cns-import";
import {reviewRows,type Filters} from "./cns-field-filters";
import {Dialog,message} from "./ui";

type Candidate=FieldApprovalItem&{field:string;rejected:boolean};
export function bulkCandidates(jobs:Job[],filters:Filters):Candidate[]{
  return jobs.flatMap(j=>reviewRows(j,filters).filter(({difference:d})=>canApproveMismatchField(j,d))
    .map(({difference:d})=>({field:d.field,trip:j.trip,code:j.code,cns:j.cns,system:d.system,erp:d.erp,
      rejected:!!j.reviews?.some(r=>r.field===d.field&&r.decision==="Reject")})));
}
export function BulkMismatchReview({candidates,version,save,close}:{candidates:Candidate[];version:number;save:Save;close:()=>void}){
  // Freeze the exact visible filter scope for this revision.
  const [snapshot]=useState(()=>candidates);
  const fields=[...new Set(snapshot.map(c=>c.field))];
  const [field,choose]=useState(fields[0]||""),[selected,select]=useState(new Set<string>());
  const [reason,setReason]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const groups=useMemo(()=>{
    const map=new Map<string,Candidate[]>();
    for(const c of snapshot){
      if(c.field!==field)continue;
      const key=JSON.stringify([c.system,c.erp]);
      const group=map.get(key);
      if(group)group.push(c);else map.set(key,[c]);
    }
    return [...map].map(([key,rows])=>({key,rows})).sort((a,b)=>b.rows.length-a.rows.length);
  },[snapshot,field]);
  const chosen=groups.filter(g=>selected.has(g.key)).flatMap(g=>g.rows);
  const rejected=chosen.filter(r=>r.rejected).length;
  const total=groups.reduce((n,g)=>n+g.rows.length,0);
  async function approve(){
    if(busy||!chosen.length||chosen.length>bulkApprovalLimit||reason.trim().length<5)return;
    setError("");setBusy(true);
    try{
      await save({op:"approveMismatchField",version,reason:reason.trim(),fieldApproval:{field,items:chosen.map(({trip,code,cns,system,erp})=>({trip,code,cns,system,erp}))}});
      close();
    }catch(e){setError(message(e));}finally{setBusy(false);}
  }
  return <Dialog title="Bulk approve mismatch field" close={()=>{if(!busy)close();}}>
    <form className="cn-stack cn-bulk-review" onSubmit={e=>{e.preventDefault();void approve();}}>
      <p>Review equivalent consignee names or addresses across all pages of the filtered report. Other differences still require reconciliation.</p>
      <label>Mismatch field<select disabled={busy} value={field} onChange={e=>{choose(e.target.value);select(new Set());setError("");}}>
        {fields.map(f=><option key={f}>{f}</option>)}
      </select></label>
      <div className="toolbar between"><strong>{chosen.length.toLocaleString("en-IN")} / {total.toLocaleString("en-IN")} selected</strong>
        <div className="cn-bulk-actions"><button type="button" className="outline" disabled={busy||!groups.length||total>bulkApprovalLimit} onClick={()=>select(new Set(groups.map(g=>g.key)))}>Select all pairs</button>
          <button type="button" className="outline" disabled={busy||!selected.size} onClick={()=>select(new Set())}>Clear</button></div>
      </div>
      <div className="scroll cn-bulk-pairs" role="region" tabIndex={0} aria-label="Mismatch value pairs">
        <table><thead><tr><th>Select</th><th>System value</th><th>ERP value</th><th>Records</th></tr></thead><tbody>
          {groups.map(({key,rows})=><tr key={key}><td><input type="checkbox" aria-label={"Approve "+rows[0].system+" as "+rows[0].erp} checked={selected.has(key)} disabled={busy} onChange={e=>select(old=>{const next=new Set(old);if(e.target.checked)next.add(key);else next.delete(key);return next;})}/></td>
            <td>{rows[0].system}</td><td>{rows[0].erp}</td><td><details><summary>{rows.length.toLocaleString("en-IN")} records</summary><ul>{rows.map(r=><li key={JSON.stringify([r.trip,r.code])}>{r.trip} · {r.code} · {r.cns}{r.rejected?" (Rejected)":""}</li>)}</ul></details></td></tr>)}
        </tbody></table>
      </div>
      {total>bulkApprovalLimit&&<small>Choose up to {bulkApprovalLimit.toLocaleString("en-IN")} records per approval, or narrow the report filters.</small>}
      {rejected>0&&<p role="status">{rejected} selected differences were previously rejected. Approving will replace those decisions.</p>}
      <label>Approval reason<textarea required minLength={5} maxLength={500} rows={2} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)} placeholder="Confirm why these values are equivalent."/></label>
      <small>Every approval is audited. Fully matched CNS may become eligible for existing billing email automation.</small>
      {error&&<p className="error" role="alert">{error}</p>}
      <div className="toolbar"><button type="submit" className="primary" disabled={busy||!chosen.length||chosen.length>bulkApprovalLimit||reason.trim().length<5}>{busy?"Approving…":"Approve "+chosen.length+" differences"}</button>
        <button type="button" className="outline" disabled={busy} onClick={close}>Cancel</button></div>
    </form>
  </Dialog>;
}
