"use client";
import {useMemo,useState,type ReactNode} from "react";
import {FileUp,Download,CalendarDays,ChartNoAxesCombined,Filter,RotateCcw,Target,TrendingUp,Truck,History,ArrowUpRight,ArrowDownRight} from "lucide-react";
import {readPortalFile} from "../lib/msil-file";
import {fyName,register,type Snapshot,type SobInput} from "../lib/monthly";
import {parseHistoricalSob,parseSob,sameSob,quarter} from "../lib/sob";
import {istDay,type State} from "../lib/cns-model";
import type {Save} from "./cns-import";
import {message} from "./ui";
import {buildSobView,performance,ratio,sobFiscalMonths,sobFiscalYear,sobQuarterNumber,type SobPeriod} from "../lib/sob-view";
import "./sob.css";
const fmt=(n:number)=>n.toLocaleString("en-IN",{maximumFractionDigits:3});
const pct=(n:number|undefined)=>n===undefined?"—":fmt(n)+"%";
const rate=(n:number|undefined)=>n===undefined?"—":n.toLocaleString("en-IN",{maximumFractionDigits:1})+"%";
const chartValue=(n:number)=>n.toLocaleString("en-IN",{maximumFractionDigits:1});
const entries=(state:State)=>Object.values(state.work||{}).filter((v):v is Snapshot=>v.kind==="sob"&&v.approved);
const label=(c:string)=>c==="BID"?"BID · Primary":"TVPB / BNGR · Secondary";
const amount=(r:SobInput)=>r.actual-r.target;
const percent=(r:SobInput)=>r.reportedAttainment??(r.target?r.actual/r.target*100:undefined);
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
const monthText=(m:string)=>new Date(m+"-01T00:00:00Z").toLocaleDateString("en-IN",{month:"short",year:"numeric",timeZone:"UTC"});
const monthShort=(m:string)=>new Date(m+"-01T00:00:00Z").toLocaleDateString("en-IN",{month:"short",timeZone:"UTC"});
const signed=(n:number)=>n>0?"+"+fmt(n):fmt(n);
const tone=(n:number)=>n<0?"negative":"positive";
type DashboardView=ReturnType<typeof buildSobView>;
const originName=(c:string)=>c==="BID"?"Primary · BID":"Secondary · TVPB";
function Metric({name,value,caption,kind,icon}:{name:string;value:string;caption:string;kind?:string;icon:ReactNode}){
  return <div className="sob-metric" data-kind={kind||"neutral"}><div className="sob-metric-top"><span>{name}</span><span className="sob-metric-icon">{icon}</span></div><strong>{value}</strong><small>{caption}</small></div>;
}
function Coverage({covered,expected}:{covered:number;expected:number}){
  return <span className="sob-coverage" data-status={covered===0?"none":covered===expected?"complete":"partial"}><i/>{covered===0?"Not imported":covered===expected?"Complete":"Partial"}{expected>0&&" · "+covered+"/"+expected}</span>;
}
function Performance({target,actual,reported}:{target:number;actual:number;reported?:number}){
  const status=performance(target,actual);
  return <span className="sob-perf" data-status={status}>{status==="met"?<ArrowUpRight size={13}/>:status==="short"?<ArrowDownRight size={13}/>:null}{rate(reported??ratio(target,actual))}{status==="no-target"&&<small> No target</small>}</span>;
}
function Trend({view,selectMonth,year}:{view:DashboardView;selectMonth:(m:string)=>void;year:number}){
  const max=Math.max(1,...view.monthly.flatMap(m=>[m.target,m.actual]));
  return <section className="panel sob-panel">
    <div className="sob-section-head"><div><h3>Monthly performance trend</h3><small>FY {fyName(year)} · latest approved cumulative MSIL snapshot per month</small></div><div className="sob-legend"><span><i className="sob-target-dot"/>Target</span><span><i className="sob-actual-dot"/>Achievement</span></div></div>
    {view.monthly.length===0?<div className="sob-empty">No reporting months are available before the selected cutoff.</div>:<div className="sob-chart-scroll"><div className="sob-chart" style={{gridTemplateColumns:"repeat("+view.monthly.length+",minmax(52px,1fr))"}}>
      {view.monthly.map(m=><button type="button" key={m.m} className="sob-chart-month" aria-pressed={m.selected} aria-label={monthText(m.m)+": "+(m.reports?"target "+fmt(m.target)+", achievement "+fmt(m.actual):"no official SOB import")+". Select month"} onClick={()=>selectMonth(m.m)}>
        <div className="sob-chart-bars">{m.reports?<><div className="sob-bar sob-target-bar" style={{height:Math.max(m.target>0?2:0,m.target/max*100)+"%"}}/><div className="sob-bar sob-actual-bar" style={{height:Math.max(m.actual>0?2:0,m.actual/max*100)+"%"}}/></>:<span className="sob-chart-missing">—</span>}</div>
        <div className="sob-chart-values"><span>{m.reports?chartValue(m.target):"—"}</span><strong>{m.reports?chartValue(m.actual):"—"}</strong></div><span className="sob-chart-label">{monthShort(m.m)}</span>
      </button>)}
    </div></div>}
    <div className="sob-note"><span>Selected period is highlighted. Select a month to drill down.</span><span>Values in CBUs; blank data is not zero.</span></div>
  </section>;
}
export function SobDashboard({state,today,goImport}:{state:State;today:string;goImport:()=>void}){
  const [month,setMonth]=useState(today.slice(0,7)),[period,setPeriod]=useState<SobPeriod>("fy"),[origin,setOrigin]=useState(""),[group,setGroup]=useState(""),[asOf,setAsOf]=useState(today);
  const [status,setStatus]=useState(""),[detailSearch,setDetailSearch]=useState(""),[sort,setSort]=useState("month"),[exporting,setExporting]=useState(false),[error,fail]=useState("");
  const all=useMemo(()=>entries(state),[state]),registry=useMemo(()=>register(state),[state]);
  const year=sobFiscalYear(month),currentYear=sobFiscalYear(today.slice(0,7));
  const years=useMemo(()=>[...new Set([currentYear,year,...all.map(v=>sobFiscalYear(v.from.slice(0,7))),...registry.filter(v=>v.month).map(v=>sobFiscalYear(v.month))])].filter(Number.isFinite).sort((a,b)=>b-a),[all,registry,currentYear,year]);
  const fiscalMonths=sobFiscalMonths(year).filter(m=>m<=today.slice(0,7));
  const view=useMemo(()=>buildSobView(all,registry,{month,period,origin,group,asOf}),[all,registry,month,period,origin,group,asOf]);
  const total=view.totals,hasReports=total.reports>0,variance=total.actual-total.target,attainment=ratio(total.target,total.actual);
  const coverage=view.coverage;
  const periodName=period==="month"?monthText(month):period==="quarter"?"FY "+fyName(year)+" · Q"+sobQuarterNumber(month):"FY "+fyName(year)+" · through "+monthText(month);
  const detailRows=useMemo(()=>{
    const term=detailSearch.trim().toLowerCase();
    const rows=view.details.filter(({snapshot:v})=>(!status||performance(v.target,v.actual)===status)&&(!term||[v.group,v.cluster,v.route||"",v.scope==="origin"?"origin total":"",v.from,v.file].some(s=>s.toLowerCase().includes(term))));
    return rows.sort((a,b)=>sort==="variance"?(a.snapshot.actual-a.snapshot.target)-(b.snapshot.actual-b.snapshot.target):sort==="achievement"?b.snapshot.actual-a.snapshot.actual:b.snapshot.from.localeCompare(a.snapshot.from)||a.snapshot.cluster.localeCompare(b.snapshot.cluster)||a.snapshot.group.localeCompare(b.snapshot.group));
  },[view,detailSearch,status,sort]);
  const latestDate=all.filter(v=>v.approved&&(!origin||v.cluster===origin)&&(!group||v.group===group)).reduce((latest,v)=>v.asOf>latest?v.asOf:latest,"");
  function setYear(y:number){
    const months=sobFiscalMonths(y).filter(m=>m<=today.slice(0,7));
    if(months.length)setMonth(months[months.length-1]);
  }
  function selectMonth(m:string){setMonth(m);setPeriod("month");}
  function reset(){setMonth(today.slice(0,7));setPeriod("fy");setOrigin("");setGroup("");setAsOf(today);setStatus("");setSort("month");setDetailSearch("");}
  async function downloadReport(){
    setExporting(true);fail("");
    try{
      const {workbook,download}=await import("../lib/cns-export");
      const safe=(v:string)=>/^\s*[=+@-]/.test(v)?"'"+v:v;
      const book=await workbook([
        {name:"Selected performance",header:["Month","MSIL Target","MSIL Achievement","Variance","Attainment %","Confirmed CBUs","Provisional rows","Coverage"],rows:view.selected.map(r=>[r.m,r.reports?r.target:"",r.reports?r.actual:"",r.reports?r.actual-r.target:"",r.reports?ratio(r.target,r.actual)??"":"",r.confirmed,r.provisional,r.covered+"/"+r.expected])},
        {name:"FY monthly trend",header:["Month","Selected period","Target","Achievement","Confirmed CBUs","Provisional rows","Coverage"],rows:view.monthly.map(r=>[r.m,r.selected?"Yes":"No",r.reports?r.target:"",r.reports?r.actual:"",r.confirmed,r.provisional,r.covered+"/"+r.expected])},
        {name:"Movement performance",header:["Movement","Target","Achievement","Variance","Attainment %","Confirmed CBUs","Provisional rows","Coverage"],rows:view.origins.map(r=>[r.cluster,r.reports?r.target:"",r.reports?r.actual:"",r.reports?r.actual-r.target:"",r.reports?ratio(r.target,r.actual)??"":"",r.confirmed,r.provisional,r.covered+"/"+r.expected])},
        {name:"Group details",header:["Month","Origin","Group","As of","SOB %","Required","Invoiced","Achieved","Variance","Attainment %","Confirmed CBUs","Provisional rows"],rows:detailRows.map(({snapshot:v,confirmed,provisional})=>[v.from.slice(0,7),v.cluster,safe(v.scope==="origin"?"Origin total":v.group),v.asOf,v.sobPercent??"",v.target,v.invoiced??"",v.actual,amount(v),percent(v)??"",confirmed,provisional])},
        {name:"SOB snapshot history",header:["Origin","Group","As of","FY quarter","SOB %","Required","Invoiced","Achievement","Source","Actor","Saved at","Revision"],rows:view.history.map(v=>[v.cluster,safe(v.group),v.asOf,quarter(v.asOf),v.sobPercent??"",v.target,v.invoiced??"",v.actual,safe(v.file),safe(v.actor),v.at,v.version])},
        {name:"Report filters",header:["Filter","Value"],rows:[["Period",periodName],["Report cutoff",asOf],["Movement",origin||"All movements"],["Exclusive group",safe(group||"All groups")],["Detail status",status||"All"],["Detail search",safe(detailSearch)],["Coverage",coverage.covered+"/"+coverage.expected]]}
      ],new Date(today+"T00:00:00+05:30").getTime());
      download(new Blob([await book.xlsx.writeBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),"MSIL_SOB_"+period+"_"+month+".xlsx");
    }catch(err){fail(message(err));}finally{setExporting(false);}
  }
  return <div className="sob-dashboard cn-stack">
    <section className="panel sob-panel sob-controls" aria-label="SOB reporting filters">
      <div className="sob-section-head"><div className="sob-heading"><span className="sob-heading-icon"><ChartNoAxesCombined size={22}/></span><div><h3>SOB performance overview</h3><small>Official MSIL target and achievement · Transport code T335</small></div></div><div className="sob-actions"><button className="outline" onClick={goImport}><FileUp size={16}/>SOB import</button><button className="primary" disabled={exporting} onClick={downloadReport}><Download size={16}/>{exporting?"Exporting…":"Export Excel"}</button></div></div>
      <div className="sob-filter-top"><div className="sob-segment" aria-label="Reporting period">{([["month","Month"],["quarter","Quarter"],["fy","FY to date"]] as const).map(([key,name])=><button type="button" key={key} aria-pressed={period===key} onClick={()=>setPeriod(key)}>{name}</button>)}</div><div className="sob-actions">{latestDate&&<button className="link" onClick={()=>{setMonth(latestDate.slice(0,7));setAsOf(latestDate);setPeriod("month");}}><CalendarDays size={15}/>Latest report</button>}<button className="link" onClick={reset}><RotateCcw size={15}/>Reset filters</button></div></div>
      <div className="sob-filter-grid">
        <label>Financial year<select value={year} onChange={e=>setYear(Number(e.target.value))}>{years.map(y=><option key={y} value={y}>FY {fyName(y)}</option>)}</select></label>
        {period==="quarter"?<label>Quarter<select value={sobQuarterNumber(month)} onChange={e=>{const selected=fiscalMonths.filter(m=>sobQuarterNumber(m)===Number(e.target.value));if(selected.length)setMonth(selected[selected.length-1]);}}>{[1,2,3,4].filter(q=>fiscalMonths.some(m=>sobQuarterNumber(m)===q)).map(q=><option key={q} value={q}>Q{q} · {["Apr–Jun","Jul–Sep","Oct–Dec","Jan–Mar"][q-1]}</option>)}</select></label>:<label>{period==="fy"?"Through month":"Reporting month"}<select value={month} onChange={e=>setMonth(e.target.value)}>{fiscalMonths.map(m=><option value={m} key={m}>{monthText(m)}</option>)}</select></label>}
        <label>Report cutoff (IST)<input type="date" max={today} value={asOf} onChange={e=>{if(e.target.value&&e.target.value<=today)setAsOf(e.target.value);}}/></label>
        <label>Movement<select value={origin} onChange={e=>{setOrigin(e.target.value);setGroup("");}}><option value="">All movements</option><option value="BID">Primary · BID</option><option value="TVPB">Secondary · TVPB / BNGR</option></select></label>
        <label>Exclusive group<select value={group} onChange={e=>setGroup(e.target.value)}><option value="">All groups</option>{view.groups.map(g=><option key={g} value={g}>{g}</option>)}</select></label>
      </div>
      <div className="sob-selection"><span><Filter size={15}/><b>{periodName}</b><span>·</span>{origin?originName(origin):"Both movements"}{group&&<><span>·</span>{group}</>}</span><Coverage {...coverage}/></div>
      {!hasReports&&<div className="sob-callout"><div><strong>No official SOB snapshots for this selection</strong><p>Import a monthly scorecard or daily cumulative report to activate target and achievement. Existing dispatch records remain visible separately.</p></div><button className="outline" onClick={goImport}><FileUp size={15}/>Import SOB</button></div>}
      {hasReports&&coverage.covered<coverage.expected&&<div className="sob-callout"><div><strong>Partial portal coverage</strong><p>Totals include only imported movement-month snapshots. Missing reports are not treated as zero.</p></div></div>}
      {error&&<p role="alert" className="error">{error}</p>}
    </section>
    <div className="sob-kpis" aria-label="Selected period performance">
      <Metric name="MSIL target" value={hasReports?fmt(total.target):"—"} caption="Official required CBUs" icon={<Target size={18}/>}/>
      <Metric name="MSIL achievement" value={hasReports?fmt(total.actual):"—"} caption="Official achieved CBUs" kind="achievement" icon={<TrendingUp size={18}/>}/>
      <Metric name="Achievement rate" value={hasReports?rate(attainment):"—"} caption={hasReports&&total.target===0?"No target denominator":"Weighted across imported reports"} kind={hasReports&&total.target>0?(variance<0?"short":"achievement"):"neutral"} icon={<ChartNoAxesCombined size={18}/>}/>
      <Metric name="Excess / shortfall" value={hasReports?signed(variance):"—"} caption={hasReports?variance<0?"Below official target":"Against official target":"Awaiting official target"} kind={hasReports?(variance<0?"short":"achievement"):"neutral"} icon={variance<0?<ArrowDownRight size={18}/>:<ArrowUpRight size={18}/>}/>
      <Metric name="Confirmed dispatch CBUs" value={fmt(total.confirmed)} caption="Confirmed VIN and dispatch date" icon={<Truck size={18}/>}/>
      <Metric name="Provisional dispatch rows" value={fmt(total.provisional)} caption="Dated, unconfirmed imported rows" kind="provisional" icon={<History size={18}/>}/>
    </div>
    <div className="sob-overview-grid">
      <Trend view={view} selectMonth={selectMonth} year={year}/>
      <section className="panel sob-panel"><div className="sob-section-head"><div><h3>Movement comparison</h3><small>Selected period · official versus internal</small></div></div>
        {view.origins.length===0?<div className="sob-empty">No movement matches these filters.</div>:<div className="sob-movement-list">{view.origins.map(r=><div className="sob-movement-card" key={r.cluster}><div className="sob-movement-head"><strong>{originName(r.cluster)}</strong><Coverage covered={r.covered} expected={r.expected}/></div>
          <div className="sob-movement-values"><div><small>Target</small><b>{r.reports?fmt(r.target):"—"}</b></div><div><small>Achievement</small><b>{r.reports?fmt(r.actual):"—"}</b></div><div><small>Attainment</small>{r.reports?<Performance target={r.target} actual={r.actual}/>:"—"}</div></div>
          <div className="sob-movement-scale" aria-hidden="true"><div className="sob-mini-track"><i className="sob-target-bar" style={{width:(r.reports?r.target/Math.max(1,r.actual,r.target)*100:0)+"%"}}/></div><div className="sob-mini-track"><i className="sob-actual-bar" style={{width:(r.reports?r.actual/Math.max(1,r.actual,r.target)*100:0)+"%"}}/></div></div>
          <div className="sob-movement-foot"><span>Confirmed <b>{fmt(r.confirmed)}</b></span><span>Provisional rows <b>{fmt(r.provisional)}</b></span></div></div>)}</div>}
      </section>
    </div>
    <section className="panel sob-panel"><div className="sob-section-head"><div><h3>Monthly volume lifting</h3><small>FY {fyName(year)} · select a month for the detailed report</small></div><span className="sob-count">{view.selected.length} selected months</span></div>
      <div className="sob-table-wrap scroll"><table><thead><tr>{["Month","Target","Achievement","Variance","Achievement %","Confirmed CBUs","Provisional rows","Portal coverage"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{view.monthly.map(r=><tr key={r.m} className={r.selected?"sob-row-selected":""}><td><button className="link" onClick={()=>selectMonth(r.m)}>{monthText(r.m)}</button></td><td>{r.reports?fmt(r.target):"—"}</td><td>{r.reports?fmt(r.actual):"—"}</td><td className={r.reports?"sob-"+tone(r.actual-r.target):""}>{r.reports?signed(r.actual-r.target):"—"}</td><td>{r.reports?<Performance target={r.target} actual={r.actual}/>:"—"}</td><td>{fmt(r.confirmed)}</td><td>{fmt(r.provisional)}</td><td><Coverage covered={r.covered} expected={r.expected}/></td></tr>)}</tbody><tfoot><tr><td>Selected period</td><td>{hasReports?fmt(total.target):"—"}</td><td>{hasReports?fmt(total.actual):"—"}</td><td>{hasReports?signed(variance):"—"}</td><td>{hasReports?rate(attainment):"—"}</td><td>{fmt(total.confirmed)}</td><td>{fmt(total.provisional)}</td><td><Coverage {...coverage}/></td></tr></tfoot></table></div>
      <small>Snapshot totals sum displayed monthly figures; MSIL rounded FY aggregates may differ. Provisional rows are not counted as confirmed CBUs.</small>
    </section>
    <section className="panel sob-panel"><div className="sob-section-head"><div><h3>Exclusive group performance</h3><small>{periodName} · latest eligible snapshot in each selected month</small></div><span className="sob-count">{detailRows.length} of {view.details.length} rows</span></div>
      <div className="sob-detail-filters"><label>Search report<input type="search" placeholder="Group, origin or source" value={detailSearch} onChange={e=>setDetailSearch(e.target.value)}/></label><label>Performance<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option><option value="met">Target met</option><option value="short">Below target</option><option value="no-target">Zero target</option></select></label><label>Sort by<select value={sort} onChange={e=>setSort(e.target.value)}><option value="month">Latest month</option><option value="variance">Largest shortfall</option><option value="achievement">Highest achievement</option></select></label></div>
      <div className="sob-table-wrap scroll"><table><thead><tr>{["Month","Movement","Group","As of","SOB %","Target","Invoiced","Achieved","Variance","Achievement %","Confirmed CBUs","Provisional rows"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{detailRows.map(({snapshot:v,confirmed,provisional})=><tr key={v.id}><td>{monthText(v.from.slice(0,7))}</td><td>{v.cluster}</td><td><b>{v.scope==="origin"?"Origin total":v.group}</b></td><td>{v.asOf}</td><td>{pct(v.sobPercent)}</td><td>{fmt(v.target)}</td><td>{v.invoiced??"—"}</td><td>{fmt(v.actual)}</td><td className={"sob-"+tone(amount(v))}>{signed(amount(v))}</td><td><Performance target={v.target} actual={v.actual} reported={percent(v)}/></td><td>{fmt(confirmed)}</td><td>{fmt(provisional)}</td></tr>)}</tbody></table>{!detailRows.length&&<div className="sob-empty">{view.details.length?"No rows match your detail filters.":"No official reports imported for the selected movement, group and period."}</div>}</div>
      <small>Historical origin totals are not added to group totals. Group-level SOB is unknown until imported. Confirmed/provisional counts in this table are limited to each report date; source-reported attainment is retained when supplied.</small>
    </section>
    <section className="panel sob-panel"><div className="sob-section-head"><div><h3>Quarterly SOB percentage history</h3><small>First observed allocations and revised percentages; never overwritten</small></div><span className="sob-count">{view.revisions.length} observations</span></div>
      {view.revisions.length?<div className="sob-table-wrap scroll"><table><thead><tr>{["FY quarter","Movement","Group","Observed on","Previous SOB","Revised SOB","Change (pp)","Source"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{view.revisions.map(({snapshot:v,previous,quarter:q})=><tr key={v.id}><td>{q}</td><td>{v.cluster}</td><td>{v.group}</td><td>{v.asOf}</td><td>{pct(previous)}</td><td><b>{pct(v.sobPercent)}</b></td><td>{previous===undefined||v.sobPercent===undefined?"—":signed(v.sobPercent-previous)}</td><td>{v.file}</td></tr>)}</tbody></table></div>:<div className="sob-empty">No group-level allocation history in the selected period.</div>}
      <details className="sob-archive"><summary>All archived snapshots in selection ({view.history.length})</summary><div className="sob-table-wrap scroll"><table><thead><tr>{["Origin","Group","As of","SOB %","Target","Achievement","File","Revision"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{view.history.map(v=><tr key={v.id}><td>{v.cluster}</td><td>{v.group}</td><td>{v.asOf}</td><td>{pct(v.sobPercent)}</td><td>{fmt(v.target)}</td><td>{fmt(v.actual)}</td><td>{v.file}</td><td>{v.version}</td></tr>)}</tbody></table></div></details>
      <small>Observed dates do not imply an official effective date. Earlier records remain available by changing the reporting period or cutoff.</small>
    </section>
  </div>;
}
