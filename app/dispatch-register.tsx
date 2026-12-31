"use client";
import {useMemo,useState} from "react";
import {Download,FileUp,Search,Columns3} from "lucide-react";
import {dispatchMissingQuality,dispatchColumns,monthlyRegister,monthlyDispatchSheets,type DispatchEntry,type DispatchField} from "../lib/monthly-register";
import {displayCell,type State} from "../lib/cns-model";
import {Dialog,message} from "./ui";
import type {Save,Workspace} from "./cns-import";
import "./monthly.css";

const size=25;
const initialColumns=["TRIPNO","VINNUMBER","REGNNO","LOADNO","INVOICEDATE","DEALERNAME","DESTINATIONCITY","EXCLUSIVEGROUP","SALESMODEL"];
const format=(v:number)=>v.toLocaleString("en-IN");
function Fill({row,columns,save,close,editable}:{row:DispatchEntry;columns:DispatchField[];save:Save;close:()=>void;editable:boolean}){
  const [draft,setDraft]=useState<Record<string,string>>({}),[note,setNote]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const missing=new Set(row.missing),canFill=editable;
  const changes=Object.entries(draft).filter(([,v])=>v.trim()).map(([key,value])=>({key,value}));
  return <Dialog title={canFill?"Complete missing dispatch fields":"Monthly report details"} close={close}>
    <form className="cn-stack" onSubmit={async e=>{
      e.preventDefault();setBusy(true);setError("");
      try{await save({op:"dispatchFill",dispatchFill:{key:row.key,values:changes},reason:note});close();}
      catch(e){setError(message(e));}finally{setBusy(false);}
    }}>
      <small>{row.source==="IMP-01"?"Primary · BID":"Secondary · TVPB"} · {row.month||"Unknown month"} · {row.file} · Source row {row.line}</small>
      {canFill&&<p>Complete blank cells using verified monthly report evidence. Existing values, source files and CNS records are unchanged.</p>}
      <div className="cn-fields">{columns.map(c=><label key={c.key}>{c.label}
        {canFill&&missing.has(c.key)?<input maxLength={512} value={draft[c.key]||""} placeholder="Missing — enter verified value" onChange={e=>setDraft({...draft,[c.key]:e.target.value})}/>:<input readOnly value={displayCell(c.label,row.values[c.key]||"")||"—"}/>}</label>)}</div>
      {!!row.supplement.length&&<details><summary>Completion history ({row.supplement.length})</summary>{row.supplement.map((v,i)=><p key={i}>{columns.find(c=>c.key===v.key)?.label||v.key}: {v.value} · {v.at.slice(0,10)} · {v.reason}</p>)}</details>}
      {canFill&&!!row.missing.length&&<><label>Source / review note<input required minLength={4} maxLength={512} value={note} onChange={e=>setNote(e.target.value)} placeholder="Verified report reference"/></label><button className="primary" type="submit" disabled={busy||!changes.length||note.trim().length<4}>{busy?"Saving…":"Save "+changes.length+" missing fields"}</button></>}
      {error&&<p className="error" role="alert">{error}</p>}
    </form>
  </Dialog>;
}
// Each server response supplies an immutable evidence map. Keep derived values
// in a weak session-memory cache so revisiting Dispatch does not reparse all rows.
type PreparedDispatch={columns:DispatchField[];entries:DispatchEntry[];search:{r:DispatchEntry;text:string}[]};
const preparedDispatch=new WeakMap<State["rows"],PreparedDispatch>();
export function prepareDispatchRegister(sourceRows:State["rows"]):PreparedDispatch{
  const cached=preparedDispatch.get(sourceRows);
  if(cached)return cached;
  const columns=dispatchColumns({rows:sourceRows});
  const entries=monthlyRegister({rows:sourceRows},columns);
  const search=entries.map(r=>({r,text:Object.values(r.values).join(" ").toLowerCase()}));
  const prepared={columns,entries,search};
  preparedDispatch.set(sourceRows,prepared);
  return prepared;
}
export function DispatchRegister({state,rights,save,imports}:{state:Workspace["state"];rights:Workspace["rights"];save:Save;imports:()=>void}){
  const sourceRows=state.rows;
  const {columns,entries,search}=useMemo(()=>prepareDispatchRegister(sourceRows),[sourceRows]);
  const [source,setSource]=useState(""),[month,setMonth]=useState(""),[query,setQuery]=useState(""),[missing,setMissing]=useState(false),[criticalOnly,setCriticalOnly]=useState(false);
  const [shown,setShown]=useState(initialColumns),[field,setField]=useState(""),[value,setValue]=useState(""),[page,setPage]=useState(0);
  const [sort,setSort]=useState(""),[reverse,setReverse]=useState(false),[opened,setOpened]=useState<string>(),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const editable=rights.role==="Admin"||rights.role==="Operations"&&rights.update;
  const filters=useMemo(()=>[...new Set([...Array.from({length:8},(_,i)=>"2026-"+String(i+4).padStart(2,"0")),...entries.map(r=>r.month).filter(Boolean)])].sort().reverse(),[entries]);
  const scoped=useMemo(()=>{const terms=query.trim().toLowerCase().split(/\s+/);return search.filter(({r,text})=>(!source||r.source===source)&&(!month||r.month===month)&&(!missing||r.missing.length>0)&&(!criticalOnly||dispatchMissingQuality(r).critical.length>0)&&(!field||!value||(value==="__blank__"?!r.values[field]?.trim():r.values[field]===value))&&terms.every(q=>text.includes(q))).map(({r})=>r);},[search,source,month,missing,criticalOnly,field,value,query]);
  const rows=useMemo(()=>sort?[...scoped].sort((a,b)=>(reverse?-1:1)*(a.values[sort]||"").localeCompare(b.values[sort]||"",undefined,{numeric:true})):scoped,[scoped,sort,reverse]);
  const choices=useMemo(()=>field?[...new Set(entries.map(r=>r.values[field]).filter(Boolean))].sort().slice(0,500):[],[entries,field]);
  const visible=columns.filter(c=>shown.includes(c.key)),last=Math.max(0,Math.ceil(rows.length/size)-1),p=Math.min(page,last);
  const active=entries.find(r=>r.key===opened);
  const reset=()=>setPage(0);
  async function exportRows(){
    setBusy(true);setError("");
    try{const {workbook,download}=await import("../lib/cns-export");const book=await workbook(monthlyDispatchSheets(rows,columns),Date.now());
      const file="MSIL Monthly Trip Details "+(month||"Filtered")+".xlsx";
      const buffer=await book.xlsx.writeBuffer();await save({op:"export",file,reason:"Dispatch monthly report · "+rows.length+" rows"});
      download(new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),file);
    }catch(e){setError(message(e));}finally{setBusy(false);}
  }
  return <div className="monthly cn-stack">
    <section className="panel mo-panel cn-stack">
      <div className="cn-tools between"><div><h2>Dispatch Data</h2><p>Monthly Trip Details · Primary and Secondary</p></div><div className="cn-tools">{(rights.role==="Admin"||rights.create||rights.update)&&<button className="outline" onClick={imports}><FileUp size={16}/>Import monthly report</button>}<button className="primary" disabled={!rows.length||busy} onClick={exportRows}><Download size={16}/>{busy?"Preparing…":"Export Excel"}</button></div></div>
      <div className="cn-tools" role="group" aria-label="Movement">{[["","Both movements"],["IMP-01","Primary · BID"],["IMP-02","Secondary · TVPB"]].map(([v,label])=><button key={v} className={source===v?"primary":"outline"} aria-pressed={source===v} onClick={()=>{setSource(v);reset();}}>{label}</button>)}</div>
      <div className="mo-metrics"><div>Dispatch rows<strong>{format(rows.length)}</strong></div><div>Primary rows<strong>{format(rows.filter(r=>r.source==="IMP-01").length)}</strong></div><div>Secondary rows<strong>{format(rows.filter(r=>r.source==="IMP-02").length)}</strong></div><div>Critical fields missing<strong>{format(rows.filter(r=>dispatchMissingQuality(r).critical.length).length)}</strong></div><div>Optional fields missing<strong>{format(rows.filter(r=>dispatchMissingQuality(r).optional.length).length)}</strong></div></div>
      <div className="cn-tools">
        <label><span><Search size={14}/> Search all report fields</span><input type="search" value={query} placeholder="VIN, trip, carrier, dealer…" onChange={e=>{setQuery(e.target.value);reset();}}/></label>
        <label>Reporting month<select value={month} onChange={e=>{setMonth(e.target.value);reset();}}><option value="">All months</option>{filters.map(m=><option key={m}>{m}</option>)}</select></label>
        <label>Field<select value={field} onChange={e=>{setField(e.target.value);setValue("");reset();}}><option value="">All fields</option>{columns.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
        {field&&<label>Exact field value<input list="dispatch-field-values" value={value==="__blank__"?"":value} placeholder="Enter or select value" onChange={e=>{setValue(e.target.value);reset();}}/><datalist id="dispatch-field-values">{choices.map(v=><option key={v} value={v}/>)}</datalist><span><input type="checkbox" checked={value==="__blank__"} onChange={e=>{setValue(e.target.checked?"__blank__":"");reset();}}/> Blank only</span></label>}
      </div>
      <div className="cn-tools dispatch-toggles"><label><span><input type="checkbox" checked={missing} onChange={e=>{setMissing(e.target.checked);reset();}}/> Missing fields only</span></label><label><span><input type="checkbox" checked={criticalOnly} onChange={e=>{setCriticalOnly(e.target.checked);reset();}}/> Critical gaps only</span></label><button className="link" onClick={()=>{setSource("");setMonth("");setQuery("");setMissing(false);setCriticalOnly(false);setField("");setValue("");reset();}}>Clear filters</button></div>
      <small>Reporting month uses recorded dispatch date, otherwise invoice date. No values are inferred from CNS or freight reports.</small>
    </section>
    <section className="panel mo-panel cn-stack">
      <div className="cn-tools between"><h3>{format(rows.length)} dispatch records</h3><details><summary><Columns3 size={15}/> Columns · {visible.length} of {columns.length}</summary><div className="cn-tools"><button className="link" onClick={()=>setShown(columns.map(c=>c.key))}>Show all</button><button className="link" onClick={()=>setShown(initialColumns)}>Default view</button></div><div className="cn-fields">{columns.map(c=><label key={c.key}><span><input type="checkbox" checked={shown.includes(c.key)} onChange={e=>setShown(e.target.checked?[...shown,c.key]:shown.filter(k=>k!==c.key))}/> {c.label}</span></label>)}</div></details></div>
      {error&&<p className="error" role="alert">{error}</p>}
      <div className="scroll cn-table"><table aria-label="Monthly trip dispatch data"><thead><tr><th>Record</th><th>Movement</th><th>Month</th><th>Recorded dispatch date</th><th>Missing fields (critical / optional)</th>{visible.map(c=><th key={c.key}><button className="link" onClick={()=>{setReverse(sort===c.key?!reverse:false);setSort(c.key);reset();}}>{c.label}{sort===c.key?reverse?" ↓":" ↑":""}</button></th>)}</tr></thead><tbody>{rows.slice(p*size,(p+1)*size).map(r=><tr key={r.key}><td><button className="link" onClick={()=>setOpened(r.key)}>{editable&&r.missing.length?"Update fields":"Details"}</button></td><td>{r.source==="IMP-01"?"Primary":"Secondary"}</td><td>{r.month||"Unknown"}</td><td>{displayCell("Dispatch Date",r.dispatch)||"—"}</td><td>{r.missing.length?`${dispatchMissingQuality(r).critical.length} / ${dispatchMissingQuality(r).optional.length}`:"Complete"}</td>{visible.map(c=><td key={c.key}>{displayCell(c.label,r.values[c.key]||"")||"—"}</td>)}</tr>)}</tbody></table></div>
      {!rows.length&&<p>No monthly report records match. Clear filters or import a Monthly Trip Details report.</p>}
      <div className="cn-tools between"><button className="outline" disabled={!p} onClick={()=>setPage(p-1)}>Previous</button><small role="status">Page {p+1} of {last+1}</small><button className="outline" disabled={p===last} onClick={()=>setPage(p+1)}>Next</button></div>
    </section>
    {active&&<Fill key={active.key} row={active} columns={columns} save={save} close={()=>setOpened(undefined)} editable={editable}/>}
  </div>;
}

