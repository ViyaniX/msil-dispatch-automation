import {useState} from "react";
import {Dialog} from "./ui";
import {useSubmit} from "./monthly-forms";
import type {Save,Workspace} from "./cns-import";
import type {RecordRow} from "../lib/monthly";
import {cnsTargets,sameCns,type CnsDecision} from "../lib/dispatch-cns";
import {displayDate,displayTime,istDay} from "../lib/cns-model";

type Props={row:RecordRow;save:Save;close:()=>void;rights:Workspace["rights"];index:Map<string,CnsDecision>};
type Target=ReturnType<typeof cnsTargets>[number];
function ReviewFields({row,save,close,rights,index,item}:Props&{item:Target}){
  const {target,values}=item;
  const decision=index.get(target);
  const last=decision&&sameCns(decision.current,values)?decision:undefined;
  const pending=last?.status==="Pending";
  const [today]=useState(()=>istDay(Date.now()));
  const [form,set]=useState(pending?last.proposal:values),[reason,note]=useState("");
  const {submit,busy,feedback}=useSubmit(save,close);
  const admin=rights.role==="Admin";
  const editable=admin||rights.role==="Billing"||rights.role==="Operations"&&rights.update;
  const changed=!sameCns(values,form);
  const ready=!!form.cns.trim()&&!!form.created&&reason.trim().length>=5&&!busy;
  function send(action:"Submit"|"Approve"|"Reject"){
    const label=action==="Submit"?"Submit for admin approval":action+" CNS";
    void submit({op:"dispatchCns",reason,dispatchCns:{action,target,before:values,proposal:form,revision:last?.version||0}},
      label+" for trip "+row.trip+"?\n"+item.label+" · "+form.cns+" · "+displayDate(form.created));
  }
  return <div className="cn-stack">
    <p>Current CNS · {values.cns||"Missing number"} · {displayDate(values.created)||"Missing date"}</p>
    {last&&<div className="panel">
      <strong>{last.status} · {last.proposal.cns} · {displayDate(last.proposal.created)}</strong>
      <p>{last.reason} · {last.actor} · {displayTime(last.at)}</p>
      {last.reviewer&&<p>{last.note} · {last.reviewer} · {displayTime(last.reviewedAt||"")}</p>}
    </div>}
    <div className="cn-fields">
      <label>CNS number<input maxLength={90} value={form.cns} readOnly={!editable||pending}
        onChange={e=>set({...form,cns:e.target.value.toUpperCase()})}/></label>
      <label>CNS date<input type="date" max={today} value={form.created} readOnly={!editable||pending}
        onChange={e=>set({...form,created:e.target.value})}/></label>
    </div>
    {editable&&(!pending||admin)&&<>
      <label>Review reason<input value={reason} placeholder="At least 5 characters" onChange={e=>note(e.target.value)}/></label>
      <small>{target.startsWith("archive:")?"Applies only to this historical row. The original workbook stays unchanged.":"Applies to this CNS requirement on every linked VIN for the trip. Changing it reopens ERP verification."}</small>
      <div className="cn-tools">
        {!pending&&<button className="outline" disabled={!changed||!ready} onClick={()=>send("Submit")}>Submit for approval</button>}
        {admin&&<button className="primary" disabled={!ready||last?.status==="Approved"&&!changed} onClick={()=>send("Approve")}>Approve CNS</button>}
        {admin&&pending&&<button className="outline" disabled={busy||reason.trim().length<5} onClick={()=>send("Reject")}>Reject update</button>}
      </div>
    </>}
    {feedback}
  </div>;
}
export function DispatchCnsReview(props:Props){
  const {row,close}=props,items=cnsTargets(row);
  const [selected,select]=useState(0);
  return <Dialog title={"Review CNS · Trip "+row.trip} close={close}>
    <div className="cn-stack">
      <p>{row.cluster} · {row.vin||"VIN missing"} · {row.vehicle} · {row.month}</p>
      {items.length>1&&<label>Requirement<select value={selected} onChange={e=>select(+e.target.value)}>
        {items.map((it,i)=><option key={it.target} value={i}>{it.label} · {it.values.cns||"Missing number"}</option>)}
      </select></label>}
      {items.length?<ReviewFields key={items[selected].target} {...props} item={items[selected]}/>:<p>Resolve the trip link in CNS Data Import before updating this record.</p>}
    </div>
  </Dialog>;
}
