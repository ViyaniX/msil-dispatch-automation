"use client";
import {useEffect,useMemo,useState} from "react";
import {compareText} from "../lib/cns-search";
import {Download,Printer} from "lucide-react";
import {displayDate,type State} from "../lib/cns-model";
import {groupBy} from "../lib/cns-engine";
import {columns,columnKeys,fiscal,fyMonths,fyName,issuesOf,metrics,official,ranges,registerSheet,summarySheet,totals,type Column,type RecordRow,type Review,type Snapshot} from "../lib/monthly";
import {DispatchCnsReview} from "./dispatch-cns-review";
import {approvalStatus,cnsIndex} from "../lib/dispatch-cns";
import {archived,dispatchData,type ArchiveRow} from "../lib/dispatch-data";
import {request,type Save,type Workspace} from "./cns-import";
import {hosted,message} from "./ui";
import {RecordDialog,ReviewDialog,useSubmit} from "./monthly-forms";
import type {Sheet} from "../lib/cns-reports";
import "./monthly.css";

type Props=Workspace&{save:Save;today:string;tab:number;navigate:(page:number)=>void};
const distinct=(values:string[])=>[...new Set(values.filter(Boolean))].sort();
const monthLabel=(m:string)=>new Date(m+"-01T00:00:00Z").toLocaleDateString("en-IN",{month:"long",year:"numeric",timeZone:"UTC"});
const groupLabel=(r:RecordRow)=>[r.cluster,r.group||"Unknown",r.subtype].join(" / ");
const span=(date:string)=>{
  const start=date.slice(0,7)+"-01";
  return [start,new Date(Date.UTC(+date.slice(0,4),+date.slice(5,7),0)).toISOString().slice(0,10)];
};
const count=(n:number)=>n.toLocaleString("en-IN");
const ratio=(v:number|null)=>v===null?"N/A":v.toFixed(2)+"%";
const filterFields:Column[]=["group","subtype","dealer","city","confirmation","status","cnsStatus","review","batch","billing","edit"];
const sizes=25;
const firstColumns:Column[]=["dispatch","status","cluster","trip","load","vehicle","vin"];
const reviewingDefault=(tab:number,current:number)=>tab===9?0:current;
function Pager({page,length,go}:{page:number;length:number;go:(n:number)=>void}){
  const pages=Math.max(1,Math.ceil(length/sizes));
  return <div className="cn-tools between mo-no-print"><button className="outline" disabled={!page} onClick={()=>go(page-1)}>Previous</button>
    <small>{count(length)} records · Page {page+1} of {pages}</small><button className="outline" disabled={page>=pages-1} onClick={()=>go(page+1)}>Next</button></div>;
}
function Sob({values,save,admin,asOf}:{values:Snapshot[];save:Save;admin:boolean;asOf:string}){
  const [from,to]=span(asOf);
  const officialData=official(values,from,to,asOf);
  const {submit,busy,feedback}=useSubmit(save);
  return <section className="panel mo-panel">
    <div className="cn-tools between"><h3>Official SOB · {monthLabel(from.slice(0,7))}</h3><small>Latest approved cumulative snapshot per group through {displayDate(asOf)}</small></div>
    {officialData?<div className="mo-metrics">{Object.entries({"Target · CBUs":officialData.target.toFixed(3),"Actual · CBUs":officialData.actual,"Variance · CBUs":officialData.variance.toFixed(3),"Attainment":ratio(officialData.attainment),"Groups":officialData.groups}).map(([label,n])=><div key={label}>{label}<strong>{n}</strong></div>)}</div>:<p>No approved monthly snapshot for this selection. Target and achievement are unknown.</p>}
    {values.length>0&&<details><summary>Snapshot history ({values.length})</summary><div className="scroll"><table><thead><tr>{["Group","Period","As of","Target","Actual","Source","Revision"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{values.map(v=><tr key={v.id}><td>{v.cluster} · {v.group}</td><td>{v.from} – {v.to}</td><td>{v.asOf}</td><td>{v.target.toFixed(3)}</td><td>{v.actual}</td><td>{v.file}</td><td>{v.version}</td></tr>)}</tbody></table></div></details>}
    {admin&&<details><summary>Approve a monthly SOB snapshot</summary>
      <form className="cn-tools" onSubmit={e=>{
        e.preventDefault();const form=new FormData(e.currentTarget),get=(key:string)=>String(form.get(key)||"");
        void submit({op:"sob",snapshot:{cluster:get("cluster"),group:get("group"),from,to,asOf,target:Number(get("target")),actual:Number(get("actual")),file:get("file")}},
          "Approve "+get("cluster")+" / "+get("group")+" for "+from+" to "+to+" as of "+asOf+"? Target "+get("target")+", achieved "+get("actual")+".");
      }}>
        <label>Origin<select name="cluster"><option>BID</option><option>TVPB</option></select></label>
        <label>Group<input name="group" required/></label><label>Source reference<input name="file" required/></label>
        <label>Target<input name="target" type="number" step="0.001" min="0" required/></label>
        <label>Achieved CBUs<input name="actual" type="number" min="0" required/></label><button className="primary" disabled={busy}>Approve snapshot</button>
      </form>{feedback}</details>}
  </section>;
}
function reviewSheet(items:Review[],state:State):Sheet{
  return {name:"Mismatch review",header:["S.No","Trip No","VIN","Batch","Source row","Field","Stored","Imported","Raw","Reason","Decision","Value","Note","Status","Actor"],
    rows:items.map((i,n)=>[n+1,state.rows[i.key]?.fields.trip||"",state.rows[i.key]?.fields.vin||"",i.batch,i.line,i.field,i.before,i.incoming,i.raw,i.reason,i.decision||"",i.value||"",i.note,i.status,i.actor]
      .map(x=>typeof x==="string"&&/^\s*[=+@-]/.test(x)?"'"+x:x))};
}
function MetricTable({groups,open,title}:{groups:[string,RecordRow[]][];open:(label:string)=>void;title:string}){
  const peak=Math.max(1,...groups.map(([,list])=>totals(list).actual));
  return <div className="scroll cn-table"><table aria-label={title}><thead><tr><th>{title}</th>{Object.values(metrics).map(v=><th key={v}>{v}</th>)}<th>Confirmed CBUs</th></tr></thead>
    <tbody>{groups.map(([label,items])=>{
      const t=totals(items);
      return <tr key={label}><td><button className="link" disabled={!items.length} onClick={()=>open(label)}>{/^\d{4}-\d\d$/.test(label)?monthLabel(label):label}</button></td>
        {Object.entries(t).map(([key,n])=><td className={n&&key==="review"?"mo-issue":""} key={key}>{items.length?count(n):"—"}</td>)}
        <td>{items.length?<meter min={0} max={peak} value={t.actual} aria-label={label+" confirmed CBUs"} title={count(t.actual)+" confirmed CBUs"}/>:"No data"}</td></tr>;
    })}</tbody></table></div>;
}
export function MonthlyWorkspace({state,rights,save,tab,navigate,today}:Props){
  const [archive,setArchive]=useState<ArchiveRow[]|undefined>(hosted?[]:undefined);
  const [loadError,setLoadError]=useState("");
  useEffect(()=>{
    if(hosted)return;
    let live=true;
    request<{rows:ArchiveRow[]}>({op:"dispatchArchive"}).then(result=>{
      if(live)setArchive(result.rows);
    }).catch(e=>{if(live)setLoadError(message(e));});
    return ()=>{live=false;};
  },[]);
  const all=useMemo(()=>dispatchData(state,archive||[],today),[state,archive,today]);
  const decisions=useMemo(()=>cnsIndex(state),[state]);
  const [incomplete,missingOnly]=useState(false);
  const [approval,chooseApproval]=useState(""),[cnsRow,reviewCns]=useState<RecordRow>();
  const current=fiscal(today.slice(0,7));
  const [year,setYear]=useState(reviewingDefault(tab,current)),[month,setMonth]=useState(""),[asOf,setDay]=useState(today);
  const [origin,setOrigin]=useState(""),[criteria,filter]=useState<Record<string,string>>({}),[basis,dateBy]=useState("dispatch");
  const [query,search]=useState(""),[start,from]=useState(""),[end,to]=useState(""),[page,go]=useState(0);
  const [sort,order]=useState<Column>("month"),[desc,reverse]=useState(false),[shown,show]=useState<Column[]>([...firstColumns,...columnKeys.filter(k=>k!=="cns"&&!firstColumns.includes(k))].slice(0,20));
  const [marked,select]=useState<string[]>([]),[editing,edit]=useState<RecordRow[]>(),[review,inspect]=useState<Review>();
  const [status,stage]=useState("Open"),[exporting,wait]=useState(false),[error,fail]=useState("");
  const reporting=tab===6,reviewing=tab===9;
  const editable=rights.role==="Admin"||rights.role==="Operations"&&rights.update;
  const months=useMemo(()=>fyMonths(year||current),[year,current]);
  const years=useMemo(()=>distinct([String(current),String(current-1),...all.map(r=>String(fiscal(r.month)||""))]).reverse(),[all,current]);
  const clear=()=>{select([]);go(0);};
  const reset=()=>{
    missingOnly(false);chooseApproval("");setCutoff("");filter({});search("");from("");to("");
    setOrigin("");setMonth("");dateBy("dispatch");clear();
    if(!reporting)setYear(0);
  };
  const validDate=asOf||today;
  const searchIndex=useMemo(()=>new Map(all.map(r=>[r,[r.vin,r.load,r.trip,r.vehicle,r.dealer,r.city,r.cns,r.batch].join(" ").toLowerCase()])),[all]);
  const fieldValues=useMemo(()=>new Map(filterFields.map(k=>[k,distinct(all.map(r=>String(r[k])))])),[all]);
  const scoped=useMemo(()=>{
    const needle=query.trim().toLowerCase(),checks=Object.entries(criteria).filter(([,v])=>!!v);
    return all.filter(r=>(!incomplete||!r.cns||!r.created||r.linked.some(j=>!j.cns||!j.created))&&(!approval||approvalStatus(r,decisions)===approval)&&(!origin||r.cluster===origin)&&checks.every(([k,v])=>r[k as Column]===v)&&
      (!query||searchIndex.get(r)!.includes(needle)));
  },[all,incomplete,approval,decisions,origin,criteria,query,searchIndex]);
  const [cutoff,setCutoff]=useState("");
  const dated=useMemo(()=>scoped.filter(r=>{
    const d=basis==="dispatch"?r.dispatch:r.invoice;
    return (reporting||!cutoff||(r.dispatch||r.invoice||r.month+"-01")<=cutoff)&&(!start||d>=start)&&(!end||!!d&&d<=end);
  }),[scoped,basis,reporting,cutoff,start,end]);
  const fy=useMemo(()=>dated.filter(r=>(!year&&!reporting)||fiscal(r.month)===(year||current)),[dated,year,reporting,current]);
  const toDate=useMemo(()=>fy.filter(r=>!r.month||(r.dispatch||r.invoice||r.month+"-01")<=validDate),[fy,validDate]);
  const base=reporting?toDate:fy;
  const rows=useMemo(()=>(month==="Unknown"?dated.filter(r=>!r.month):base.filter(r=>!month||r.month===month))
    .sort((a,b)=>(desc?-1:1)*compareText(a[sort],b[sort])),[month,dated,base,desc,sort]);
  const selected=new Set(marked),selection=rows.filter(r=>selected.has(r.key));
  const reviewKeys=useMemo(()=>new Set(rows.map(r=>r.key)),[rows]);
  const issues=useMemo(()=>issuesOf(state),[state]);
  const reviews=useMemo(()=>issues.filter(i=>(reviewKeys.has(i.key)||state.rows[i.key]?.meta?.removed&&status==="resolved"&&!query&&!year&&!month&&!origin&&!start&&!end&&!Object.values(criteria).some(Boolean))&&
    (status==="Open"?i.status!=="resolved":i.status===status)),[issues,reviewKeys,state.rows,status,query,year,month,origin,start,end,criteria]);
  const filtered=reviewing?reviews:rows;
  const p=Math.min(page,Math.max(0,Math.ceil(filtered.length/sizes)-1)),chunk=rows.slice(p*sizes,(p+1)*sizes);
  const mGroups=useMemo((): [string,RecordRow[]][]=>reporting?months.map(m=>[m,toDate.filter(r=>r.month===m)]):[],[reporting,months,toDate]);
  const movement=useMemo(()=>reporting?[...groupBy(rows,groupLabel)]:[],[reporting,rows]);
  const periods=useMemo(()=>reporting?Object.entries(ranges(validDate)).map(([label,day])=>[label,dated.filter(r=>{const d=r.dispatch||r.invoice;return d>=day&&d<=validDate;})] as [string,RecordRow[]]):[],[reporting,validDate,dated]);
  const t=useMemo(()=>totals(rows),[rows]);
  const snapshots=useMemo(()=>reporting?Object.values(state.work||{}).filter((v):v is Snapshot=>v.kind==="sob"&&(!origin||v.cluster===origin)&&(!criteria.group||criteria.group===v.group)):[],[reporting,state.work,origin,criteria.group]);
  function monthChange(value:string){
    setMonth(value);clear();if(value&&value!=="Unknown")setYear(fiscal(value));
    if(value&&value!=="Unknown"){const last=span(value+"-01")[1];setDay(last<today?last:today);}
  }
  function drill(label:string){
    setMonth(label);clear();
    if(reporting)setCutoff(validDate);
    navigate(8);
  }
  async function download(items:RecordRow[],report=false){
    wait(true);fail("");
    try{
      const {workbook,download}=await import("../lib/cns-export");
      const sheets:Sheet[]=reviewing?[reviewSheet(reviews,state)]:[registerSheet(items)];
      if(report){
        sheets.unshift(summarySheet(mGroups),summarySheet(periods,"Period totals"),summarySheet(movement,"Group and movement"));
        sheets.push(registerSheet(periods[0][1],"Daily MIS"),registerSheet(toDate,"April to date"),registerSheet(fy,"FY report"),
          registerSheet(items.filter(r=>!r.issued||r.conflict),"CNS exceptions"),registerSheet(items,"Billing readiness"),
          reviewSheet(issues.filter(i=>reviewKeys.has(i.key)),state));
      }
      const book=await workbook(sheets,new Date().getTime());
      const file="TLI "+(reviewing?"Mismatch review":report?"Dispatch and CNS":"Register")+" "+(month||fyName(year))+".xlsx";
      const buffer=await book.xlsx.writeBuffer();
      await save({op:"export",file});
      download(new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),file);
    }catch(err){fail(message(err));}finally{wait(false);}
  }
  if(loadError)return <p className="error" role="alert">Dispatch history could not be loaded. {loadError} Use Refresh to retry.</p>;
  if(!archive)return <div className="loading" role="status">Loading dispatch data…</div>;
  const workbookRows=rows.filter(r=>r.status==="Workbook date").length;
  const awaiting=rows.filter(r=>!r.dispatch).length;
  return <div className="monthly cn-stack">
    <section className="panel mo-panel mo-filter" aria-label="Dispatch filters">
      <div className="dispatch-search">
        <label className="mo-search">Search<input type="search" placeholder="VIN, load, trip, carrier or CNS" value={query} onChange={e=>{search(e.target.value);clear();}}/></label>
        <label>Financial year<select value={year|| (reporting?current:0)} onChange={e=>{
          const y=Number(e.target.value);setYear(y);setMonth("");setDay(y&&y!==current?(y+1)+"-03-31":today);clear();
        }}>{!reporting&&<option value="0">All financial years</option>}{years.map(y=><option key={y} value={y}>{fyName(+y)}</option>)}</select></label>
        <label>Reporting month<select value={month} onChange={e=>monthChange(e.target.value)}>
          <option value="">All months</option>
          {months.map(m=><option key={m} value={m}>{monthLabel(m)}{today.startsWith(m)?" · Current":""}</option>)}<option>Unknown</option></select></label>
        <label>Cluster / origin<select value={origin} onChange={e=>{setOrigin(e.target.value);clear();}}><option value="">Both origins</option><option>BID</option><option>TVPB</option></select></label>
        {reporting&&<label>As of · IST<input type="date" required max={today} value={asOf} onChange={e=>{const day=e.target.value;if(day&&day<=today){setYear(fiscal(day.slice(0,7)));setMonth("");setDay(day);clear();}}}/></label>}
        <label>CNS approval<select value={approval} onChange={e=>{chooseApproval(e.target.value);clear();}}>
          <option value="">All decisions</option>{["Unreviewed","Pending","Approved","Rejected","Unlinked"].map(s=><option key={s}>{s}</option>)}
        </select></label>
      </div>
      <div className="cn-tools dispatch-toggles">
        <label><span><input type="checkbox" checked={incomplete} onChange={e=>{missingOnly(e.target.checked);clear();}}/> Missing CNS number or date</span></label>
        <button className="link" onClick={reset}>Clear filters</button>
        <small role="status">{count(filtered.length)} {reviewing?"reviews":"records"}</small>
      </div>
      <details><summary>Dates and field filters · {Object.values(criteria).filter(Boolean).length+Number(!!start)+Number(!!end)} active</summary>
        <div className="cn-fields">
          <label>Date basis<select value={basis} onChange={e=>{dateBy(e.target.value);clear();}}><option value="dispatch">Dispatch Date</option><option value="invoice">Invoice Date</option></select></label>
          <label>From<input type="date" value={start} onChange={e=>{from(e.target.value);clear();}}/></label>
          <label>To<input type="date" value={end} onChange={e=>{to(e.target.value);clear();}}/></label>
          {filterFields.map(k=><label key={k}>{columns[k]}<select value={criteria[k]||""} onChange={e=>{filter({...criteria,[k]:e.target.value});clear();}}>
            <option value="">All</option>{fieldValues.get(k)!.map(v=><option key={v}>{v}</option>)}</select></label>)}
        </div>
      </details>
      {start&&end&&start>end&&<div className="error" role="alert">The start date is later than the end date.
        <button className="link" onClick={()=>{from(end);to(start);clear();}}>Swap dates</button></div>}
      <div className="filter-tags">
        {!reporting&&cutoff&&<button onClick={()=>{setCutoff("");clear();}}>Through {cutoff} ×</button>}
        {(start||end)&&<button aria-label="Remove date range" onClick={()=>{from("");to("");clear();}}>
          {basis==="dispatch"?"Dispatch":"Invoice"} · {start&&"From "+displayDate(start)} {end&&"to "+displayDate(end)} ×</button>}
        {filterFields.map(k=>criteria[k]&&<button key={k} aria-label={"Remove "+columns[k]+" filter"}
          onClick={()=>{filter({...criteria,[k]:""});clear();}}>{columns[k]} · {criteria[k]} ×</button>)}
      </div>
      <small>Through {displayDate(today)} · Workbook dates are shown as recorded. Pending TVP trips use the load month when available and wait for an exit date.</small>
    </section>
    {error&&<p className="error" role="alert">{error}</p>}
    {reporting?<><section className="panel mo-panel">
      <div className="cn-tools between"><h3>Internal dispatch · {month||fyName(year)} through {displayDate(validDate)}</h3>
        <div className="cn-tools mo-no-print"><button className="outline" onClick={()=>window.print()}><Printer size={16}/>Print / PDF</button>
          <button className="primary" disabled={exporting||!toDate.length} onClick={()=>download(rows,true)}><Download size={16}/>{exporting?"Preparing…":"Export Excel"}</button></div></div>
      <div className="mo-metrics">{(["actual","provisional","pending","issued","pendingCns","review"] as const).map(k=>
        <button key={k} onClick={()=>{
          const tests={actual:{confirmation:"Confirmed"},provisional:{status:"Provisional"},pending:{confirmation:"Pending"},issued:{cnsStatus:"Confirmed"},pendingCns:{cnsStatus:"Pending"},review:{review:"Review"}};
          filter({...criteria,...tests[k]});drill(month);
        }}>{metrics[k]}<strong>{rows.length?count(t[k]):"—"}</strong></button>)}</div>
      {!rows.length&&<p>No records in this selection. Check the period or open CNS Data Import.</p>}
      <MetricTable groups={mGroups} title="Monthly trend" open={drill}/>
      <MetricTable groups={periods} title="Period to date" open={label=>{from(ranges(validDate)[label as keyof ReturnType<typeof ranges>]);setYear(0);dateBy("dispatch");drill("");}}/>
      <small>Periods use the as-of date across months. Weeks start Monday. Actuals count confirmed VIN rows once, including stockyard trips with multiple CNS legs.</small>
      {!!movement.length&&<MetricTable groups={movement} title="Movement distribution" open={label=>{const [cluster,group,subtype]=label.split(" / ");setOrigin(cluster);filter({...criteria,group:group==="Unknown"?"":group,subtype});drill(month);}}/>}
    </section>
    <Sob values={snapshots} save={save} admin={rights.role==="Admin"} asOf={validDate}/></>:reviewing?
    <section className="panel mo-panel"><div className="cn-tools between"><h3>Monthly field mismatches</h3>
      <label>Decision<select value={status} onChange={e=>{stage(e.target.value);clear();}}>{["Open","pending","under_review","approved","corrected","rejected","resolved"].map(x=><option key={x}>{x}</option>)}</select></label>
      <button className="outline" onClick={()=>navigate(4)}>ERP mismatches</button>
      <button className="primary" disabled={!reviews.length||exporting} onClick={()=>download([])}>Export mismatches</button></div>
      <div className="scroll cn-table"><table aria-label="Monthly mismatch review"><thead><tr>{["Action","Trip","VIN","Field","Stored","Imported","Reason","Status","Row"].map(x=><th key={x}>{x}</th>)}</tr></thead>
        <tbody>{reviews.slice(p*sizes,(p+1)*sizes).map(i=><tr key={i.id}><td><button className="link" onClick={()=>inspect(i)}>{editable&&i.status!=="resolved"?"Review and update":"Details"}</button></td>
          <td>{state.rows[i.key]?.fields.trip}</td><td>{state.rows[i.key]?.fields.vin||"Missing"}</td><td>{i.field}</td><td>{i.before||"—"}</td><td>{i.incoming||"—"}</td><td>{i.reason}</td><td>{i.status}</td><td>{i.line}</td></tr>)}</tbody></table></div>
      {!reviews.length&&<p>No matching field reviews. Check the financial year and filters.</p>}
      <Pager length={reviews.length} page={p} go={go}/>
    </section>:
    <section className="panel mo-panel">
      <div className="cn-tools between"><h3>{count(rows.length)} records</h3>
        <div className="cn-tools">
          {editable&&<button className="primary" disabled={!selection.length||selection.some(archived)} onClick={()=>edit(selection)}>Update selected ({selection.length})</button>}
          <button className="outline" disabled={!selection.length||exporting} onClick={()=>download(selection)}>Export selected</button>
          <button className="outline" disabled={!rows.length||exporting} onClick={()=>download(rows)}>Export filtered</button>
        </div></div>
      <div className="cn-tools between">
        <small>{count(workbookRows)} workbook dates · {count(t.provisional)} provisional · {count(awaiting)} awaiting date · {count(t.actual)} confirmed CBUs</small>
        <details><summary>Dispatch tools</summary><div className="cn-tools">
          <button className="link" onClick={()=>navigate(6)}>Monthly reports</button>
          {editable&&<button className="link" onClick={()=>navigate(7)}>Source files</button>}
          <button className="link" onClick={()=>navigate(9)}>Review changes ({reviews.length})</button>
        </div></details>
      </div>
      {selection.some(archived)&&<small>Historical rows are read-only. Select live rows only to update dispatch details.</small>}
      <details><summary>Columns · {shown.length}</summary><div className="cn-fields">{columnKeys.filter(k=>k!=="cns").map(k=><label key={k}><span><input type="checkbox" checked={shown.includes(k)} onChange={e=>show(e.target.checked?[...shown,k]:shown.filter(v=>v!==k))}/> {columns[k]}</span></label>)}</div></details>
      <div className="scroll cn-table"><table aria-label="Monthly dispatch records"><thead><tr>
        <th><input type="checkbox" aria-label="Select visible records" checked={!!chunk.length&&chunk.every(r=>selected.has(r.key))} onChange={e=>{for(const r of chunk)if(e.target.checked)selected.add(r.key);else selected.delete(r.key);select([...selected]);}}/></th><th>Record</th><th>CNS approval</th><th>CNS number</th>
        {shown.map(k=><th key={k}><button className="link" onClick={()=>{order(k);reverse(sort===k?!desc:false);go(0);}}>{columns[k]}{sort===k?desc?" ↓":" ↑":""}</button></th>)}</tr></thead>
        <tbody>{chunk.map(r=><tr key={r.key}><td><input type="checkbox" aria-label={"Select "+r.trip+" "+r.vin} checked={selected.has(r.key)} onChange={e=>select(e.target.checked?[...marked,r.key]:marked.filter(x=>x!==r.key))}/></td>
          <td>{archived(r)?r.line?"History":"TVPFret":<button className="link" onClick={()=>edit([r])}>{editable?"Edit":"Details"}</button>}</td>
          <td><button className="link" onClick={()=>reviewCns(r)}>Review CNS</button> · {approvalStatus(r,decisions)}</td>
          <td>{r.cns||"—"}</td>
          {shown.map(k=><td key={k} className={k==="review"&&r.conflict?"mo-issue":k==="status"&&r.confirmed?"mo-good":""}>{k==="dispatch"||k==="invoice"?displayDate(String(r[k]))||"—":String(r[k])||"—"}</td>)}</tr>)}</tbody></table></div>
      {!rows.length&&<p>No records match. Clear filters or choose another financial year.</p>}
      <Pager length={rows.length} page={p} go={go}/>
    </section>}
    {cnsRow&&<DispatchCnsReview key={cnsRow.key} row={cnsRow} index={decisions} save={save} rights={rights} close={()=>reviewCns(undefined)}/>}
    {editing&&<RecordDialog canCns={["Admin","Operations","Billing"].includes(rights.role)} rows={editing} state={state} close={()=>{edit(undefined);clear();}} editable={editable} save={save}/>}
    {review&&<ReviewDialog item={review} state={state} close={()=>inspect(undefined)} editable={editable} save={save}/>}
  </div>;
}
