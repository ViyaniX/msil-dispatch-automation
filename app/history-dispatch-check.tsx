"use client";
import {useMemo,useState} from "react";
import {categories,dispatchMonths,dispatchSheets,additionsSheet,type Audit} from "../lib/history-dispatch-check";
import {displayDate} from "../lib/cns-model";

export function DispatchCheck({audit}:{audit:Audit}){
  const [month,setMonth]=useState(""),[category,select]=useState("1070"),[term,search]=useState(""),[exceptions,toggle]=useState(false),[page,go]=useState(0);
  const grouped=useMemo(()=>({
    checks:audit.checks.filter(r=>!month||r.month===month),
    loads:audit.loads.filter(r=>!month||r.month===month)
  }),[audit,month]);
  const issue=(r:Audit["checks"][number])=>r.issues.length||r.qtyStatus!=="Same quantity"||!["Workbook only","Same date"].includes(r.dateStatus);
  const q=term.trim().toUpperCase();
  const sheets=dispatchSheets({
    checks:grouped.checks.filter(r=>r.category===category&&(!exceptions||issue(r))&&[r.trip,r.load,r.vehicle].some(t=>t.toUpperCase().includes(q))),
    loads:grouped.loads.filter(r=>(!exceptions||r.issues.length)&&r.load.toUpperCase().includes(q))
  });
  const extra=audit.additions.filter(a=>!month||month===a.month);
  const sheet=category==="TVPFret only"?additionsSheet(extra.filter(a=>[a.record.trip,a.record.load,a.record.vehicle].some(t=>t.toUpperCase().includes(q)))):sheets.find(s=>s.name===category),rows=sheet?.rows||[];
  const last=Math.max(0,Math.ceil(rows.length/20)-1),p=Math.min(last,page);
  function change(value:string){select(value);go(0);search("");toggle(false);}
  return <section className="panel cn-stack">
    <div className="cn-tools between"><h3>Dispatch date and CBU checks</h3>
      <label>Dispatch month<select value={month} onChange={e=>{setMonth(e.target.value);go(0);}}>
        <option value="">April–November 2026</option>{dispatchMonths.map(m=><option key={m}>{m}</option>)}</select></label></div>
    <p>TVP dispatch follows the load exit date (IST). Compare it with the workbook dispatch date. Load attachment is shown separately. Upload TVP load exit files in Historical Imports to verify pending dates.</p>
    {!!extra.length&&<div className="prod-saved"><button className="link" onClick={()=>change("TVPFret only")}>TVPFret only ({extra.length})</button> · Missing trips are included once in their monthly reports. Primary uses invoice month. Secondary uses exit month when available. Attachment month is a provisional grouping only.</div>}
    <div className="scroll cn-table"><table aria-label="Dispatch check summary"><thead><tr>
      {["Movement","Trips","Same quantity","Check quantity or VIN","No quantity","Same date","Different dates","Workbook only","Other date checks"].map(h=><th key={h}>{h}</th>)}
    </tr></thead><tbody>{categories.map(name=>{
      const list=grouped.checks.filter(r=>r.category===name);
      if(name==="Unclassified"&&!list.length)return null;
      return <tr key={name}><td><button className="link" aria-pressed={category===name} onClick={()=>change(name)}>{name}</button></td>
        <td>{list.length}</td><td>{list.filter(r=>r.qtyStatus==="Same quantity").length}</td>
        <td>{list.filter(r=>!["Same quantity","Unavailable"].includes(r.qtyStatus)).length}</td>
        <td>{list.filter(r=>r.qtyStatus==="Unavailable").length}</td>
        {["Same date","Different dates","Workbook only"].map(status=><td key={status}>{list.filter(r=>r.dateStatus===status).length}</td>)}
        <td>{list.filter(r=>!["Same date","Different dates","Workbook only"].includes(r.dateStatus)).length}</td></tr>;
    })}</tbody></table></div>
    <small>Select a movement for details. 1069 uses the BID dispatch date and the onward load and carrier. Those vehicles also appear under 1070. Compare 1068 against Primary Monthly Trip Details.</small>
    <div className="cn-tools"><button className="outline" onClick={()=>change("Load quantities")}>Load quantities ({grouped.loads.length})</button>
      <strong>{grouped.loads.filter(r=>r.issues.length).length} loads need review</strong></div>
    <small>CBUs use distinct VINs per trip. Load quantities compare the workbook count once per load. Quantity and date checks are independent of CNS readiness.</small>
    <div className="cn-tools"><h3>{category}</h3><label>{category==="Load quantities"?"Find load":"Trip, load or carrier"}<input type="search" value={term} onChange={e=>{search(e.target.value);go(0);}}/></label>
      <label><span><input type="checkbox" checked={exceptions} onChange={e=>{toggle(e.target.checked);go(0);}}/> Date, quantity or link exceptions only</span></label></div>
    <div className="scroll cn-table"><table aria-label="Dispatch check details"><thead><tr>{sheet?.header.map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.slice(p*20,p*20+20).map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v===""?"—":displayDate(String(v))}</td>)}</tr>)}</tbody></table></div>
    <div className="cn-tools between"><button className="outline" disabled={!p} onClick={()=>go(p-1)}>Previous checks</button>
      <small>{rows.length} records · Page {p+1} of {last+1}</small><button className="outline" disabled={p===last} onClick={()=>go(p+1)}>Next checks</button></div>
  </section>;
}
