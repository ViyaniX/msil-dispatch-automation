"use client";
import {useEffect,useMemo,useState} from "react";
import {FreightResults} from "./history-import";
import {matchFreight,tripIndex} from "../lib/history-freight";
import {History} from "lucide-react";
import {compareHistory,liveReports,movements,inPeriod,columns,type Snapshot,type Historical,type Movement,type Result} from "../lib/dispatch-history";
import {displayDate,type State} from "../lib/cns-model";
import {request} from "./cns-import";
import {Dialog,message} from "./ui";
import {monthlyWorkbook,prepareMonths,type MonthReport} from "../lib/history-monthly-report";
import {dispatchAudit,type Audit} from "../lib/history-dispatch-check";
import {DispatchCheck} from "./history-dispatch-check";

const periods=Array.from({length:9},(_,i)=>"2026-"+String(i+3).padStart(2,"0"));
const labels=["VIN","Trip No","Load No","Carrier No","Invoice date","Engine No","Dealer","City","Model","Group"];
const sourcePeriod=(r:Historical,basis:string)=>basis==="Month"?r.month:basis==="Dispatch"?r.dispatch.slice(0,7):r.invoice.slice(0,7);
const monthLabels=["March","April","May","June","July","August","September","October","November"];

function Details({item,close}:{item:Result;close:()=>void}){
  const r=item.record;
  return <Dialog title={movements[r.source]+" · Row "+r.line} close={close}>
    <div className="cn-stack">
      <p><b>{item.status}</b> · {item.reason||"VIN and required trip fields agree."}</p>
      <div className="scroll"><table><thead><tr><th>Field</th><th>Historical workbook</th>
        {item.matches.map((m,i)=><th key={i}>{m.file} · Row {m.line}</th>)}</tr></thead>
        <tbody>{columns.map((key,i)=><tr key={key}><th>{labels[i]}</th><td>{r[key]||"—"}</td>
          {item.matches.map((m,n)=><td key={n}>{m[key]||"—"}</td>)}</tr>)}</tbody></table></div>
      <dl className="cn-detail">{Object.entries({Month:r.month,Dispatch:displayDate(r.dispatch),"CNS No":r.cns,"CNS date":displayDate(r.created),
        Consigner:r.consigner,Consignee:r.consignee,"Secondary freight":r.freight,Remarks:r.remarks}).map(([label,v])=>
        <div key={label}><dt>{label}</dt><dd>{v||"—"}</dd></div>)}</dl>
      {!!Object.keys(r.merged).length&&<p>Shared cells · {Object.entries(r.merged).map(([k,line])=>k+" from row "+line).join(", ")}</p>}
      {!!r.formula.length&&<p>Saved formula results · {r.formula.join(", ")}</p>}
    </div>
  </Dialog>;
}

type DispatchProps={state:State;imports:()=>void};
function MonthlyDownloads({months,audit}:{months:MonthReport[];audit:Audit}){
  const [busy,wait]=useState(false),[error,fail]=useState("");
  async function save(selected:MonthReport[]){
    wait(true);fail("");
    try{
      const {download}=await import("../lib/cns-export");
      const book=await monthlyWorkbook(selected,audit);
      const blob=new Blob([await book.xlsx.writeBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
      download(blob,"Monthly Trip Details "+(selected.length===1?selected[0].month:"Apr-Nov")+" 2026.xlsx");
    }catch(e){fail(message(e));}finally{wait(false);}
  }
  return <section className="panel cn-stack">
    <div className="cn-tools between"><h3>Monthly Trip Details · April–November 2026</h3>
      <button className="primary" disabled={busy} onClick={()=>save(months)}>{busy?"Preparing Excel…":"Download all months"}</button></div>
    <p>Primary uses the workbook dispatch date. TVP uses the load exit date. Missing or disputed exits leave workbook dates provisional. Each download includes December’s 22-column layout, four movement checks and load quantities. March invoices dispatched in April stay in April.</p>
    <small>Drafts include all dispatch rows. Check the Review sheet for missing monthly details and discrepancies. Primary trip freight uses the verified trip total once per trip. Secondary trip freight stays blank unless supplied by Monthly Trip Details.</small>
    <div className="scroll cn-table"><table aria-label="Monthly report downloads"><thead><tr>
      {["Month","Primary rows","Secondary rows","TVPFret only","Freight matched rows","Review rows","Excel"].map(h=><th key={h}>{h}</th>)}
    </tr></thead><tbody>{months.map(m=><tr key={m.month}>
      <td>{m.month}</td><td>{m.primary.rows.length}</td><td>{m.secondary.rows.length}</td><td>{m.extra}</td><td>{m.matched}</td><td>{m.review.length}</td>
      <td><button className="link" aria-label={"Download "+m.month} disabled={busy||!(m.primary.rows.length+m.secondary.rows.length)} onClick={()=>save([m])}>Download</button></td>
    </tr>)}</tbody></table></div>
    {error&&<p className="error" role="alert">{error}</p>}
  </section>;
}
export function HistoricalDispatch(props:DispatchProps){
  const [previous,select]=useState(false);
  return <>
    <div className="cn-tools" role="group" aria-label="Report source">
      <button className={previous?"outline":"primary"} aria-pressed={!previous} onClick={()=>select(false)}>New uploads</button>
      <button className={previous?"primary":"outline"} aria-pressed={previous} onClick={()=>select(true)}>Earlier comparison</button>
    </div>
    <Comparison key={String(previous)} {...props} previous={previous}/>
  </>;
}
function Comparison({state,imports,previous}:DispatchProps&{previous:boolean}){
  const [byTrip,setByTrip]=useState(false);
  const [snapshot,set]=useState<Snapshot>(),[error,fail]=useState("");
  const [source,choose]=useState<Movement>("BID"),[period,month]=useState(""),[basis,basisChange]=useState("Month");
  const [stage,filter]=useState("All"),[q,search]=useState(""),[page,go]=useState(0);
  const [detail,open]=useState<Result>();
  useEffect(()=>{
    let live=true;
    request<Snapshot>({op:"historyRead",previous}).then(s=>{if(live){set(s);setByTrip(!!s.freight?.length);}}).catch(e=>{if(live)fail(message(e));});
    return ()=>{live=false;};
  },[previous]);
  const freight=useMemo(()=>snapshot?matchFreight(tripIndex(snapshot),snapshot.freight||[]):[],[snapshot]);
  const current=useMemo(()=>previous?liveReports(state):[],[state,previous]);
  const comparison=useMemo(()=>compareHistory(snapshot?.rows||[],snapshot?.batches||[],current),[snapshot,current]);
  const audit=useMemo(()=>snapshot&&!previous?dispatchAudit(snapshot,comparison.results,state.settings):null,[snapshot,previous,comparison,state.settings]);
  const months=useMemo(()=>prepareMonths(comparison.results,freight,audit?.additions,audit?.exits),[comparison,freight,audit]);
  function reset(){go(0);filter("All");month("");search("");}
  if(!snapshot)return error?<p role="alert">{error}</p>:<p role="status">Loading historical dispatch…</p>;
  const inScope=(r:Historical)=>basis==="Month"?monthLabels.includes(r.month):inPeriod(basis==="Dispatch"?r.dispatch:r.invoice);
  const all=comparison.results.filter(x=>x.record.source===source),scope=all.filter(x=>inScope(x.record));
  const selected=scope.filter(x=>!period||sourcePeriod(x.record,basis)===period);
  const only=comparison.onlyMonthly.filter(r=>r.source===source&&(!period||r.invoice.slice(0,7)===(basis==="Month"?periods[monthLabels.indexOf(period)]:period)));
  const categories=[["All",selected.length],...["Matched","Waiting","Review"].map(k=>[k,selected.filter(x=>x.status===k).length]),["Monthly only",only.length]] as const;
  const visible=selected.filter(x=>stage==="All"||x.status===stage);
  const entries=stage==="Monthly only"?only.map(r=>({r,item:undefined as Result|undefined,note:r.file+" · "+r.line})):
    visible.map(item=>({r:item.record,item,note:item.reason||(item.matches[0]?.live?"Current Monthly Trip Details":item.matches[0]?.file)}));
  const rows=entries.filter(({r,item})=>[r.vin,r.trip,r.vehicle,r.load,item?.record.cns,r.dealer].join(" ").toLowerCase().includes(q.trim().toLowerCase()));
  const last=Math.max(0,Math.ceil(rows.length/25)-1),p=Math.min(last,page);
  return <>
    <section className="panel cn-stack">
      <div className="cn-tools between"><h3 className="cn-import-title"><History/>Staged file comparison</h3><small>{snapshot.file} · March–November 2026</small></div>
      {previous?<p>Earlier comparison using previously staged reports and current monthly records. New uploads are excluded.</p>:
        <div className="cn-tools between"><span>{snapshot.batches.length} monthly files · {snapshot.freight?.length||0} TVPFret files · {snapshot.exits?.length||0} TVP exit files · New uploads only</span>
          <button className="outline" onClick={imports}>Upload reports</button></div>}
      {error&&<p role="alert" className="error">{error}</p>}
    </section>
    {audit&&<><DispatchCheck audit={audit}/><MonthlyDownloads months={months} audit={audit}/></>}
    <section className="panel cn-stack">
      <div className="cn-tools">{(["BID","TVPB"] as const).map(m=><button key={m} aria-pressed={source===m}
        className={source===m?"primary":"outline"} onClick={()=>{choose(m);reset();}}>{movements[m]}</button>)}</div>
      <div className="cn-tools" role="group" aria-label="Comparison type">
        <button className={byTrip?"primary":"outline"} aria-pressed={byTrip} onClick={()=>setByTrip(true)}>TVPFret by Trip No</button>
        <button className={!byTrip?"primary":"outline"} aria-pressed={!byTrip} onClick={()=>setByTrip(false)}>Monthly Trip Details</button>
      </div>
    </section>
    {byTrip?<section className="panel cn-stack">
      <h3>TVPFret by Trip No</h3>
      <p>Freight is compared by invoice month. Use Monthly Trip Details to verify each VIN against the workbook.</p>
      <FreightResults key={source} items={freight.filter(t=>t.source===source)}/></section>:
    <section className="panel cn-stack">
      <div className="cn-tools">
        <label>Period basis<select value={basis} onChange={e=>{basisChange(e.target.value);reset();}}><option value="Month">Workbook month</option><option value="Dispatch">Dispatch date</option><option value="Invoice">Invoice date</option></select></label>
        <label>Period<select value={period} onChange={e=>{month(e.target.value);go(0);}}><option value="">March–November</option>
          {monthLabels.map((label,i)=><option key={label} value={basis==="Month"?label:periods[i]}>{label}</option>)}</select></label>
        <label>Search history<input type="search" placeholder="Trip, VIN, load, carrier or CNS" value={q} onChange={e=>{search(e.target.value);go(0);}}/></label>
      </div>
      <div className="cn-tools">{categories.map(([label,n])=><button key={label} className={stage===label?"primary":"outline"} aria-pressed={stage===label}
        onClick={()=>{filter(String(label));go(0);}}>{label} · {n}</button>)}</div>
      <small>{all.length} workbook rows · {all.length-scope.length} outside period. Counts are rows, not CBU totals. Monthly-only rows use invoice month. Select a row number to compare details.</small>
      <div className="scroll cn-table"><table aria-label="Staged file comparison"><thead><tr>
        {["Row","Result","Trip No","VIN","Carrier No","Invoice date","Dispatch date","CNS No","CNS date","Load No","Details"].map(h=><th key={h}>{h}</th>)}
      </tr></thead><tbody>{rows.slice(p*25,p*25+25).map(({r,item,note},i)=><tr key={i}>
        <td>{item?<button className="link" onClick={()=>open(item)}>{r.line}</button>:r.line}</td>
        <td><span className={"badge "+(item?.status==="Matched"?"positive":item?.status==="Review"?"prod-red":"")}>{item?.status||"Monthly only"}</span></td>
        <td>{r.trip||"—"}</td><td>{r.vin||"—"}</td><td>{r.vehicle||"—"}</td><td>{displayDate(r.invoice)}</td>
        <td>{displayDate(item?.record.dispatch||"")||"—"}</td><td>{item?.record.cns||"—"}</td><td>{displayDate(item?.record.created||"")||"—"}</td>
        <td>{r.load||"—"}</td><td>{note}</td></tr>)}</tbody></table></div>
      {!rows.length&&<p>No rows for this selection.</p>}
      <div className="cn-tools between"><button className="outline" disabled={!p} onClick={()=>go(p-1)}>Previous</button>
        <small>{rows.length} rows · Page {p+1} of {last+1}</small><button className="outline" disabled={p===last} onClick={()=>go(p+1)}>Next</button></div>
    </section>}
    {detail&&<Details item={detail} close={()=>open(undefined)}/>}
  </>;
}
