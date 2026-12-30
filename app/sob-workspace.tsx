"use client";
import {useMemo,useState} from "react";
import {FileUp,Download,ChartNoAxesCombined} from "lucide-react";
import {readPortalFile} from "../lib/msil-file";
import {fiscal,fyMonths,fyName,register,type Snapshot,type SobInput} from "../lib/monthly";
import {latestSob,parseHistoricalSob,parseSob,sameSob,sobRevisions,quarter} from "../lib/sob";
import {istDay,type State} from "../lib/cns-model";
import type {Save} from "./cns-import";
import {message} from "./ui";
const fmt=(n:number)=>n.toLocaleString("en-IN",{maximumFractionDigits:3});
const pct=(n:number|undefined)=>n===undefined?"—":fmt(n)+"%";
const entries=(state:State)=>Object.values(state.work||{}).filter((v):v is Snapshot=>v.kind==="sob"&&v.approved);
const label=(c:string)=>c==="BID"?"BID · Primary":"TVPB / BNGR · Secondary";
const amount=(r:SobInput)=>r.actual-r.target;
const percent=(r:SobInput)=>r.reportedAttainment??(r.target?r.actual/r.target*100:undefined);
const sum=(rows:SobInput[])=>({target:rows.reduce((n,r)=>n+r.target,0),actual:rows.reduce((n,r)=>n+r.actual,0)});
export function SobImport({state,save,admin}:{state:State;save:Save;admin:boolean}){
  const [today]=useState(()=>istDay(Date.now())),[day,setDay]=useState(today),[origin,setOrigin]=useState("BID"),[mode,setMode]=useState("daily");
  const [rows,setRows]=useState<SobInput[]>([]),[busy,wait]=useState(false),[error,fail]=useState(""),[notice,notify]=useState("");
  const old=useMemo(()=>entries(state),[state]); // workspace revisions invalidate previous preview comparisons
  const fresh=rows.filter(r=>!old.some(o=>sameSob(o,r)));
  const reset=()=>{setRows([]);fail("");notify("");};
  async function read(file:File){
    reset();wait(true);
    try{
      const grid=await readPortalFile(file);
      const values=mode==="daily"?parseSob(grid,origin,day,file.name):parseHistoricalSob(grid,file.name);
      if(values.some(v=>v.asOf>today))throw Error("Future report dates are not allowed.");
      setRows(values);
    }catch(err){fail(message(err));}finally{wait(false);}
  }
  if(!admin)return <p>Only administrators can approve official SOB imports. Operations users can view the dashboard.</p>;
  return <div className="cn-stack">
    <div className="cn-tools"><FileUp size={19}/><h3>SOB Target & Achievement import</h3></div>
    <p>Upload the MSIL cumulative SOB report. The report date, origin and group determine the snapshot; previous percentages remain in history.</p>
    <div className="cn-fields">
      <label>Report type<select value={mode} disabled={busy} onChange={e=>{setMode(e.target.value);reset();}}><option value="daily">MSIL daily SOB export</option><option value="history">Historical monthly origin totals</option></select></label>
      {mode==="daily"&&<><label>Company / origin<select value={origin} disabled={busy} onChange={e=>{setOrigin(e.target.value);reset();}}><option value="BID">Bangalore-Bidadi (Primary)</option><option value="TVPB">BNGR / TVPB (Secondary)</option></select></label><label>Report as of (IST)<input type="date" value={day} max={today} disabled={busy} onChange={e=>{setDay(e.target.value);reset();}}/></label></>}
      <label>MSIL report file<input type="file" accept=".xls,.xlsx,.csv,.html,.htm" disabled={busy||mode==="daily"&&!day} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void read(f);}}/></label>
    </div>
    <small>{mode==="daily"?"Required columns: GROUP CODE, SOB, REQUIRED, INVOICED, ACHIEVEMENTS. Subtotals are excluded.":"Historical Excel/CSV headings: MONTH (YYYY-MM), ORIGIN, REQUIRED, ACHIEVEMENTS, optional ATTAINMENT. Origin totals have no group-level SOB percentage."}</small>
    {mode==="history"&&<button type="button" className="outline" onClick={async()=>{const {download}=await import("../lib/cns-export");download(new Blob(["MONTH,ORIGIN,REQUIRED,ACHIEVEMENTS,ATTAINMENT\n"],{type:"text/csv"}),"SOB_Historical_Import_Template.csv");}}>Download historical template</button>}
    {rows.length>0&&<><div className="cn-tools between"><strong>{rows.length} validated rows · {fresh.length} new / revised · {rows.length-fresh.length} unchanged</strong><small>{quarter(rows[0].asOf)}</small></div>
      <div className="scroll"><table><thead><tr>{["Origin","Group","As of","SOB %","Target","Invoiced","Achieved","Variance","Decision"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.cluster+r.group+r.asOf}><td>{r.cluster}</td><td>{r.group}</td><td>{r.asOf}</td><td>{pct(r.sobPercent)}</td><td>{fmt(r.target)}</td><td>{r.invoiced??"—"}</td><td>{fmt(r.actual)}</td><td>{fmt(amount(r))}</td><td>{fresh.includes(r)?old.some(o=>o.cluster===r.cluster&&o.group===r.group&&o.asOf===r.asOf)?"New revision":"New snapshot":"Unchanged"}</td></tr>)}</tbody></table></div>
      <button type="button" className="primary" disabled={busy||!fresh.length} onClick={async()=>{
        if(!confirm("Approve "+fresh.length+" SOB report rows? Earlier snapshots remain unchanged."))return;
        wait(true);fail("");
        try{await save({op:"sob",snapshots:fresh,file:fresh[0].file});notify("SOB report saved. Open Target vs Achievement to review.");setRows([]);}catch(err){fail(message(err));}finally{wait(false);}
      }}>Commit SOB import</button></>}
    {busy&&<p role="status">Processing SOB report…</p>}{error&&<p className="error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  </div>;
}
export function SobDashboard({state,today,goImport}:{state:State;today:string;goImport:()=>void}){
  const [month,setMonth]=useState(today.slice(0,7)),[origin,setOrigin]=useState(""),[group,setGroup]=useState("");
  const all=useMemo(()=>entries(state),[state]),registry=useMemo(()=>register(state),[state]);
  const year=fiscal(month),months=fyMonths(year).filter(m=>m<=today.slice(0,7)),scope=all.filter(v=>!origin||v.cluster===origin);
  const groups=[...new Set(scope.filter(v=>v.scope!=="origin").map(v=>v.group))].sort();
  const selected=scope.filter(v=>!group||v.group===group);
  const latest=latestSob(selected,month,today);
  const current=latest.filter(v=>!group||v.group===group);
  const monthly=months.map(m=>{const rows=latestSob(selected,m,today),tot=sum(rows);return {m,rows,...tot,internal:registry.filter(r=>r.confirmed&&r.month===m&&(!origin||r.cluster===origin)&&(!group||r.group===group)).length};});
  const fyRows=monthly.filter(v=>v.rows.length),fyTotals=fyRows.reduce((a,r)=>({target:a.target+r.target,actual:a.actual+r.actual}),{target:0,actual:0});
  const total=sum(current),internal=registry.filter(r=>r.confirmed&&r.month===month&&(!origin||r.cluster===origin)&&(!group||r.group===group)).length;
  const revisions=sobRevisions(selected),history=selected.slice().sort((a,b)=>b.asOf.localeCompare(a.asOf)||b.version-a.version);
  const [exporting,setExporting]=useState(false),[error,fail]=useState("");
  async function downloadReport(){
    setExporting(true);fail("");
    try{
      const {workbook,download}=await import("../lib/cns-export");
      const safe=(v:string)=>/^\s*[=+@-]/.test(v)?"'"+v:v;
      const book=await workbook([
        {name:"Monthly comparison",header:["Month","MSIL Target","MSIL Achievement","Variance","Internal confirmed CBUs","Portal coverage"],rows:monthly.map(r=>[r.m,r.rows.length?r.target:"",r.rows.length?r.actual:"",r.rows.length?r.actual-r.target:"",r.internal,r.rows.length?r.rows.map(v=>v.cluster+":"+v.asOf).join("; "):"Not imported"])},
        {name:"SOB snapshot history",header:["Origin","Group","As of","FY quarter","SOB %","Required","Invoiced","Achievement","Source","Actor","Saved at","Revision"],rows:history.map(v=>[v.cluster,safe(v.group),v.asOf,quarter(v.asOf),v.sobPercent??"",v.target,v.invoiced??"",v.actual,safe(v.file),safe(v.actor),v.at,v.version])}
      ],new Date(today+"T00:00:00+05:30").getTime());
      download(new Blob([await book.xlsx.writeBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),"MSIL_SOB_"+month+".xlsx");
    }catch(err){fail(message(err));}finally{setExporting(false);}
  }
  return <div className="monthly cn-stack">
    <section className="panel mo-panel">
      <div className="cn-tools between"><h3><ChartNoAxesCombined size={19}/> Target vs Achievement</h3><div className="cn-tools"><button className="outline" onClick={goImport}><FileUp size={16}/>SOB import</button><button className="outline" disabled={exporting} onClick={downloadReport}><Download size={16}/>Export Excel</button></div></div>
      <div className="cn-fields"><label>Month<input type="month" value={month} min="2020-04" max={today.slice(0,7)} onChange={e=>{if(e.target.value&&e.target.value<=today.slice(0,7))setMonth(e.target.value);}}/></label><label>Movement<select value={origin} onChange={e=>{setOrigin(e.target.value);setGroup("");}}><option value="">All movements</option><option value="BID">{label("BID")}</option><option value="TVPB">{label("TVPB")}</option></select></label><label>Exclusive group<select value={group} onChange={e=>setGroup(e.target.value)}><option value="">All groups</option>{groups.map(g=><option key={g}>{g}</option>)}</select></label></div>
      <div className="mo-metrics">{[["MSIL required",current.length?fmt(total.target):"—"],["MSIL achievement",current.length?fmt(total.actual):"—"],["Excess / shortfall",current.length?fmt(total.actual-total.target):"—"],["Achievement %",current.length&&total.target?pct(total.actual/total.target*100):"—"],["Confirmed dispatch CBUs",fmt(internal)]].map(([k,v])=><div key={k}>{k}<strong>{v}</strong></div>)}</div>
      <small>MSIL figures use the latest imported cumulative snapshot per group. Internal dispatch counts use confirmed VINs and dispatch dates; they are not CNS or trip counts. Missing portal data is not zero.</small>
      {!current.length&&<p>Official SOB data not imported for this selection.</p>}{error&&<p role="alert" className="error">{error}</p>}
    </section>
    <section className="panel mo-panel"><h3>Exclusive group performance</h3><div className="scroll"><table><thead><tr>{["Movement","Group","As of","SOB %","Required","Invoiced","Achieved","Variance","Achievement %","Internal CBUs"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{current.map(v=><tr key={v.id}><td>{label(v.cluster)}</td><td>{v.scope==="origin"?"Origin total":v.group}</td><td>{v.asOf}</td><td>{pct(v.sobPercent)}</td><td>{fmt(v.target)}</td><td>{v.invoiced??"—"}</td><td>{fmt(v.actual)}</td><td style={{color:amount(v)<0?"#b42318":undefined}}>{fmt(amount(v))}</td><td>{pct(percent(v))}</td><td>{fmt(registry.filter(r=>r.confirmed&&r.cluster===v.cluster&&r.month===month&&r.dispatch<=v.asOf&&(v.scope==="origin"||r.group===v.group)).length)}</td></tr>)}</tbody></table></div></section>
    <section className="panel mo-panel"><h3>FY {fyName(year)} · Monthly volume lifting</h3><small>{fyRows.length} of {months.length} months with portal snapshots · Imported totals {fmt(fyTotals.target)} target / {fmt(fyTotals.actual)} achievement (displayed source figures; may differ from MSIL rounded FY aggregate).</small>
      <div className="scroll"><table><thead><tr>{["Month","Required","Achieved","Achievement","Internal confirmed","Portal coverage"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{monthly.map(r=><tr key={r.m}><td>{r.m}</td><td>{r.rows.length?fmt(r.target):"—"}</td><td>{r.rows.length?fmt(r.actual):"—"}</td><td>{r.rows.length&&r.target?<><progress max={Math.max(r.actual,r.target)} value={r.actual}/> {pct(r.actual/r.target*100)}</>:"—"}</td><td>{fmt(r.internal)}</td><td>{r.rows.length?[...new Set(r.rows.map(v=>v.cluster))].join(" / "):"Not imported"}</td></tr>)}</tbody></table></div>
    </section>
    <section className="panel mo-panel"><h3>Quarterly SOB percentage history</h3><small>First observed date or revised percentage, not a presumed effective date. Historical percentages remain unknown until supplied.</small><div className="scroll"><table><thead><tr>{["FY quarter","Origin","Group","Observed on","Previous SOB","New SOB","Source"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{revisions.map(({snapshot:v,previous,quarter:q})=><tr key={v.id}><td>{q}</td><td>{v.cluster}</td><td>{v.group}</td><td>{v.asOf}</td><td>{pct(previous)}</td><td>{pct(v.sobPercent)}</td><td>{v.file}</td></tr>)}</tbody></table></div>{!revisions.length&&<p>No group allocation history imported.</p>}<details><summary>All archived snapshots ({history.length})</summary><div className="scroll"><table><thead><tr>{["Origin","Group","As of","SOB %","Target","Achievement","File","Revision"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{history.map(v=><tr key={v.id}><td>{v.cluster}</td><td>{v.group}</td><td>{v.asOf}</td><td>{pct(v.sobPercent)}</td><td>{fmt(v.target)}</td><td>{fmt(v.actual)}</td><td>{v.file}</td><td>{v.version}</td></tr>)}</tbody></table></div></details></section>
  </div>;
}
