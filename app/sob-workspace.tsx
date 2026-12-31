"use client";
import {useMemo,useState,type ReactNode} from "react";
import {FileUp,Download,CalendarDays,ChartNoAxesCombined,Filter,RotateCcw,Target,TrendingUp,ArrowUpRight,ArrowDownRight} from "lucide-react";
import {readPortalFile} from "../lib/msil-file";
import {fyName,type Snapshot,type SobInput} from "../lib/monthly";
import {parseHistoricalSob,parseSob,sameSob,quarter} from "../lib/sob";
import {istDay,type State} from "../lib/cns-model";
import type {Save} from "./cns-import";
import {message} from "./ui";
import {buildSobView,performance,ratio,sobFiscalMonths,sobFiscalYear,sobQuarterNumber,type SobPeriod} from "../lib/sob-view";
import {sobChartAxis,type SobChartMode} from "../lib/sob-chart";
import "./sob.css";
import {ChartCanvas,type ChartFactory} from "./chart-canvas";
import {sobChartSeries} from "../lib/chart-model";
import {useMotionRef} from "./ui-motion";
import {SobForecast} from "./sob-forecast";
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
  const valueRef=useMotionRef<HTMLElement>(value,"metric");
  return <div className="sob-metric" data-kind={kind||"neutral"}><div className="sob-metric-top"><span>{name}</span><span className="sob-metric-icon">{icon}</span></div><strong ref={valueRef}>{value}</strong><small>{caption}</small></div>;
}
function Coverage({covered,expected}:{covered:number;expected:number}){
  return <span className="sob-coverage" data-status={covered===0?"none":covered===expected?"complete":"partial"}><i/>{covered===0?"Not imported":covered===expected?"Complete":"Partial"}{expected>0&&" · "+covered+"/"+expected}</span>;
}
function Performance({target,actual,reported}:{target:number;actual:number;reported?:number}){
  const status=performance(target,actual);
  return <span className="sob-perf" data-status={status}>{status==="met"?<ArrowUpRight size={13}/>:status==="short"?<ArrowDownRight size={13}/>:null}{rate(reported??ratio(target,actual))}{status==="no-target"&&<small> No target</small>}</span>;
}
function Trend({view,selectMonth,year}:{view:DashboardView;selectMonth:(m:string)=>void;year:number}){
  const [mode,setMode]=useState<SobChartMode>("volume"),[hover,setHover]=useState("");
  const axis=useMemo(()=>sobChartAxis(view.monthly,mode),[view.monthly,mode]);
  const focus=view.monthly.find(m=>m.m===hover)||view.selected.filter(m=>m.reports).at(-1)||view.monthly.filter(m=>m.reports).at(-1);
  const unit=mode==="attainment"?"%":"CBUs";
  const factory=useMemo<ChartFactory<"bar"|"line">>(()=>theme=>{
    const series=sobChartSeries(view.monthly,mode);
    const colors=view.monthly.map(m=>m.actual<m.target?theme.alert:theme.actual);
    return {type:mode==="attainment"?"line":"bar",data:{labels:view.monthly.map(m=>monthShort(m.m)),datasets:mode==="volume"?[
      {type:"bar",label:"Target",data:series.target,backgroundColor:theme.target,borderRadius:6,maxBarThickness:34},
      {type:"bar",label:"Achievement",data:series.actual,backgroundColor:theme.actual,borderRadius:6,maxBarThickness:34}
    ]:mode==="attainment"?[
      {type:"line",label:"Achievement %",data:series.value,borderColor:theme.actual,pointBackgroundColor:colors,pointBorderColor:colors,pointRadius:4,pointHoverRadius:7,borderWidth:2.5,tension:.25,spanGaps:false},
      {type:"line",label:"100% target",data:series.reference,borderColor:theme.muted,borderDash:[5,4],pointRadius:0,borderWidth:1}
    ]:[{type:"bar",label:"Variance",data:series.value,backgroundColor:colors,borderRadius:6,maxBarThickness:44}]},
      options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},
        scales:{x:{offset:true,grid:{display:false},ticks:{color:theme.muted,maxRotation:0,autoSkip:true}},y:{min:axis.min,max:axis.max,grid:{color:theme.grid},ticks:{color:theme.muted,callback:v=>chartValue(Number(v))+(mode==="attainment"?"%":"")}}},
        plugins:{tooltip:{callbacks:{title:items=>items.length?monthText(view.monthly[items[0].dataIndex].m):"",label:item=>item.dataset.label+": "+(item.parsed.y===null?"Not imported":fmt(item.parsed.y)+(mode==="attainment"?"%":" CBUs")),footer:items=>{if(!items.length)return "";const m=view.monthly[items[0].dataIndex];return m.reports?"Variance "+signed(m.actual-m.target)+" CBUs · "+rate(ratio(m.target,m.actual)):"No official snapshot";}}}},
        onHover:(_event,items)=>setHover(items.length?view.monthly[items[0].index].m:""),
        onClick:(_event,items)=>{if(items.length)selectMonth(view.monthly[items[0].index].m);}},
      plugins:[{id:"selectedPeriod",beforeDatasetsDraw(chart){const x=chart.scales.x,{top,bottom,left,right}=chart.chartArea;const width=(right-left)/view.monthly.length;chart.ctx.save();chart.ctx.fillStyle=theme.selection;view.monthly.forEach((m,i)=>{if(m.selected)chart.ctx.fillRect(x.getPixelForValue(i)-width/2,top,width,bottom-top);});chart.ctx.restore();}}]};
  },[view.monthly,axis,mode,selectMonth]);
  return <section className="panel sob-panel sob-trend" aria-label="Monthly performance chart">
    <div className="sob-section-head"><div><h3>Monthly performance trend</h3><small>FY {fyName(year)} · latest approved cumulative MSIL snapshot per month</small></div>
      <div className="sob-segment sob-chart-mode" aria-label="Chart measure">{([["volume","Volume"],["attainment","Achievement %"],["variance","Variance"]] as const).map(([key,name])=><button type="button" key={key} aria-pressed={mode===key} onClick={()=>setMode(key)}>{name}</button>)}</div>
    </div>
    <div className="sob-chart-context">
      {focus?<><div className="sob-chart-context-month"><strong>{monthText(focus.m)}</strong><small>{focus.reports?"Official snapshot":"Not imported"}</small></div>
        <div><small>Target</small><b>{focus.reports?fmt(focus.target):"—"}</b></div><div><small>Achievement</small><b>{focus.reports?fmt(focus.actual):"—"}</b></div>
        <div><small>Achievement %</small><b className={focus.reports&&focus.target>0?"sob-"+tone(focus.actual-focus.target):""}>{focus.reports?rate(ratio(focus.target,focus.actual)):"—"}</b></div>
        <div><small>Variance</small><b className={focus.reports?"sob-"+tone(focus.actual-focus.target):""}>{focus.reports?signed(focus.actual-focus.target):"—"}</b></div></>:<small>No imported reports to compare.</small>}
    </div>
    <div className="sob-chart-heading"><span className="sob-axis-unit">{unit}</span>
      <div className="sob-legend">{mode==="volume"?<><span><i className="sob-target-dot"/>Target</span><span><i className="sob-actual-dot"/>Achievement</span></>:<><span><i className="sob-actual-dot"/>{mode==="variance"?"Excess / met":"Target met"}</span><span><i className="sob-short-dot"/>Below target</span>{mode==="attainment"&&<span><i className="sob-reference-dot"/>100% target</span>}</>}</div>
    </div>
    {view.monthly.length===0?<div className="sob-empty">No reporting months are available before the selected cutoff.</div>:<div>
      <ChartCanvas factory={factory} label="Monthly SOB performance chart" className="chartjs-sob" height={306} motionKey={mode} labels={mode==="attainment"?"percent":mode==="variance"?"variance":"value"}/>
      <div className="chartjs-sob-months" aria-label="Select reporting month">{view.monthly.map(m=><button type="button" key={m.m} aria-pressed={m.selected} aria-label={monthText(m.m)+": "+(m.reports?"target "+fmt(m.target)+", achievement "+fmt(m.actual):"no official SOB import")+". Select month"} onMouseEnter={()=>setHover(m.m)} onMouseLeave={()=>setHover("")} onFocus={()=>setHover(m.m)} onBlur={()=>setHover("")} onClick={()=>selectMonth(m.m)}>{monthShort(m.m)}<small>{m.reports?mode==="attainment"?rate(ratio(m.target,m.actual)):mode==="variance"?signed(m.actual-m.target):fmt(m.actual):"—"}</small>{mode==="volume"&&<small className="chartjs-month-target">{m.reports?"T "+fmt(m.target):"—"}</small>}</button>)}</div>
    </div>}
    <div className="sob-note"><span>Hover or focus to inspect; select a month to drill down.</span><span>Highlighted months = selected period. Missing report ≠ zero.</span></div>
  </section>;
}
function SnapshotArchive({history}:{history:Snapshot[]}){
  const [open,setOpen]=useState(false),[page,setPage]=useState(0);
  const size=50,last=Math.max(0,Math.ceil(history.length/size)-1),current=Math.min(page,last);
  return <details className="sob-archive" onToggle={e=>setOpen(e.currentTarget.open)}><summary>All archived snapshots in selection ({history.length})</summary>
    {open&&<><div className="sob-table-wrap scroll"><table><thead><tr>{["Origin","Group","As of","SOB %","Target","Achievement","File","Revision"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{history.slice(current*size,(current+1)*size).map(v=><tr key={v.id}><td>{v.cluster}</td><td>{v.group}</td><td>{v.asOf}</td><td>{pct(v.sobPercent)}</td><td>{fmt(v.target)}</td><td>{fmt(v.actual)}</td><td>{v.file}</td><td>{v.version}</td></tr>)}</tbody></table></div>
      {last>0&&<div className="sob-archive-pages"><small>{current*size+1}–{Math.min((current+1)*size,history.length)} of {history.length}</small><button className="outline" disabled={current===0} onClick={()=>setPage(current-1)}>Previous</button><button className="outline" disabled={current===last} onClick={()=>setPage(current+1)}>Next</button></div>}</>}
  </details>;
}
export function SobDashboard({snapshots:all,today,goImport}:{snapshots:Snapshot[];today:string;goImport:()=>void}){
  const [month,setMonth]=useState(today.slice(0,7)),[period,setPeriod]=useState<SobPeriod>("fy"),[origin,setOrigin]=useState(""),[group,setGroup]=useState(""),[asOf,setAsOf]=useState(today);
  const [status,setStatus]=useState(""),[detailSearch,setDetailSearch]=useState(""),[sort,setSort]=useState("month"),[exporting,setExporting]=useState(false),[error,fail]=useState("");
  const year=sobFiscalYear(month),currentYear=sobFiscalYear(today.slice(0,7));
  const years=useMemo(()=>[...new Set([currentYear,year,...all.map(v=>sobFiscalYear(v.from.slice(0,7)))])].filter(Number.isFinite).sort((a,b)=>b-a),[all,currentYear,year]);
  const fiscalMonths=sobFiscalMonths(year).filter(m=>m<=today.slice(0,7));
  const view=useMemo(()=>buildSobView(all,[],{month,period,origin,group,asOf}),[all,month,period,origin,group,asOf]);
  const total=view.totals,hasReports=total.reports>0,variance=total.actual-total.target,attainment=ratio(total.target,total.actual);
  const coverage=view.coverage;
  const movementChart=useMemo<ChartFactory<"bar">>(()=>theme=>({type:"bar",data:{labels:view.origins.map(r=>r.cluster),datasets:[
    {label:"Target",data:view.origins.map(r=>r.reports?r.target:null),backgroundColor:theme.target,borderRadius:4,maxBarThickness:20},
    {label:"Achievement",data:view.origins.map(r=>r.reports?r.actual:null),backgroundColor:theme.actual,borderRadius:4,maxBarThickness:20}]},
    options:{indexAxis:"y",responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},scales:{x:{beginAtZero:true,grid:{color:theme.grid},ticks:{color:theme.muted,maxTicksLimit:5}},y:{grid:{display:false},ticks:{color:theme.muted}}}}}),[view.origins]);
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
        {name:"Selected performance",header:["Month","MSIL Target","MSIL Achievement","Variance","Attainment %","Coverage"],rows:view.selected.map(r=>[r.m,r.reports?r.target:"",r.reports?r.actual:"",r.reports?r.actual-r.target:"",r.reports?ratio(r.target,r.actual)??"":"",r.covered+"/"+r.expected])},
        {name:"FY monthly trend",header:["Month","Selected period","Target","Achievement","Coverage"],rows:view.monthly.map(r=>[r.m,r.selected?"Yes":"No",r.reports?r.target:"",r.reports?r.actual:"",r.covered+"/"+r.expected])},
        {name:"Movement performance",header:["Movement","Target","Achievement","Variance","Attainment %","Coverage"],rows:view.origins.map(r=>[r.cluster,r.reports?r.target:"",r.reports?r.actual:"",r.reports?r.actual-r.target:"",r.reports?ratio(r.target,r.actual)??"":"",r.covered+"/"+r.expected])},
        {name:"Group details",header:["Month","Origin","Group","As of","SOB %","Required","Invoiced","Achieved","Variance","Attainment %"],rows:detailRows.map(({snapshot:v})=>[v.from.slice(0,7),v.cluster,safe(v.scope==="origin"?"Origin total":v.group),v.asOf,v.sobPercent??"",v.target,v.invoiced??"",v.actual,amount(v),percent(v)??""])},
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
      {!hasReports&&<div className="sob-callout"><div><strong>No official SOB snapshots for this selection</strong><p>Import a monthly scorecard or daily cumulative report to activate target and achievement.</p></div><button className="outline" onClick={goImport}><FileUp size={15}/>Import SOB</button></div>}
      {hasReports&&coverage.covered<coverage.expected&&<div className="sob-callout"><div><strong>Partial portal coverage</strong><p>Totals include only imported movement-month snapshots. Missing reports are not treated as zero.</p></div></div>}
      {error&&<p role="alert" className="error">{error}</p>}
    </section>
    <div className="sob-kpis" aria-label="Selected period performance">
      <Metric name="MSIL target" value={hasReports?fmt(total.target):"—"} caption="Official required CBUs" icon={<Target size={18}/>}/>
      <Metric name="MSIL achievement" value={hasReports?fmt(total.actual):"—"} caption="Official achieved CBUs" kind="achievement" icon={<TrendingUp size={18}/>}/>
      <Metric name="Achievement rate" value={hasReports?rate(attainment):"—"} caption={hasReports&&total.target===0?"No target denominator":"Weighted across imported reports"} kind={hasReports&&total.target>0?(variance<0?"short":"achievement"):"neutral"} icon={<ChartNoAxesCombined size={18}/>}/>
      <Metric name="Excess / shortfall" value={hasReports?signed(variance):"—"} caption={hasReports?variance<0?"Below official target":"Against official target":"Awaiting official target"} kind={hasReports?(variance<0?"short":"achievement"):"neutral"} icon={variance<0?<ArrowDownRight size={18}/>:<ArrowUpRight size={18}/>}/>
    </div>
    <div className="sob-overview-grid">
      <Trend view={view} selectMonth={selectMonth} year={year}/>
      <section className="panel sob-panel"><div className="sob-section-head"><div><h3>Movement comparison</h3><small>Selected period · official MSIL performance · shared scale</small></div></div>
        {view.origins.length===0?<div className="sob-empty">No movement matches these filters.</div>:<div className="sob-movement-list"><ChartCanvas label="SOB target and achievement by movement" factory={movementChart} className="chartjs-sob-movement" height={165} labels="value"/>{view.origins.map(r=><div className="sob-movement-card" key={r.cluster}><div className="sob-movement-head"><strong>{originName(r.cluster)}</strong><Coverage covered={r.covered} expected={r.expected}/></div>
          <div className="sob-movement-values"><div><small>Target</small><b>{r.reports?fmt(r.target):"—"}</b></div><div><small>Achievement</small><b>{r.reports?fmt(r.actual):"—"}</b></div><div><small>Attainment</small>{r.reports?<Performance target={r.target} actual={r.actual}/>:"—"}</div></div>

          </div>)}</div>}
      </section>
    </div>
    <section className="panel sob-panel"><div className="sob-section-head"><div><h3>Monthly volume lifting</h3><small>FY {fyName(year)} · select a month for the detailed report</small></div><span className="sob-count">{view.selected.length} selected months</span></div>
      <div className="sob-table-wrap scroll"><table><thead><tr>{["Month","Target","Achievement","Variance","Achievement %","Portal coverage"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{view.monthly.map(r=><tr key={r.m} className={r.selected?"sob-row-selected":""}><td><button className="link" onClick={()=>selectMonth(r.m)}>{monthText(r.m)}</button></td><td>{r.reports?fmt(r.target):"—"}</td><td>{r.reports?fmt(r.actual):"—"}</td><td className={r.reports?"sob-"+tone(r.actual-r.target):""}>{r.reports?signed(r.actual-r.target):"—"}</td><td>{r.reports?<Performance target={r.target} actual={r.actual}/>:"—"}</td><td><Coverage covered={r.covered} expected={r.expected}/></td></tr>)}</tbody><tfoot><tr><td>Selected period</td><td>{hasReports?fmt(total.target):"—"}</td><td>{hasReports?fmt(total.actual):"—"}</td><td>{hasReports?signed(variance):"—"}</td><td>{hasReports?rate(attainment):"—"}</td><td><Coverage {...coverage}/></td></tr></tfoot></table></div>
      <small>Snapshot totals sum displayed monthly figures; MSIL rounded FY aggregates may differ.</small>
    </section>
    <section className="panel sob-panel"><div className="sob-section-head"><div><h3>Exclusive group performance</h3><small>{periodName} · latest eligible snapshot in each selected month</small></div><span className="sob-count">{detailRows.length} of {view.details.length} rows</span></div>
      <div className="sob-detail-filters"><label>Search report<input type="search" placeholder="Group, origin or source" value={detailSearch} onChange={e=>setDetailSearch(e.target.value)}/></label><label>Performance<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option><option value="met">Target met</option><option value="short">Below target</option><option value="no-target">Zero target</option></select></label><label>Sort by<select value={sort} onChange={e=>setSort(e.target.value)}><option value="month">Latest month</option><option value="variance">Largest shortfall</option><option value="achievement">Highest achievement</option></select></label></div>
      <div className="sob-table-wrap scroll"><table><thead><tr>{["Month","Movement","Group","As of","SOB %","Target","Invoiced","Achieved","Variance","Achievement %"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{detailRows.map(({snapshot:v})=><tr key={v.id}><td>{monthText(v.from.slice(0,7))}</td><td>{v.cluster}</td><td><b>{v.scope==="origin"?"Origin total":v.group}</b></td><td>{v.asOf}</td><td>{pct(v.sobPercent)}</td><td>{fmt(v.target)}</td><td>{v.invoiced??"—"}</td><td>{fmt(v.actual)}</td><td className={"sob-"+tone(amount(v))}>{signed(amount(v))}</td><td><Performance target={v.target} actual={v.actual} reported={percent(v)}/></td></tr>)}</tbody></table>{!detailRows.length&&<div className="sob-empty">{view.details.length?"No rows match your detail filters.":"No official reports imported for the selected movement, group and period."}</div>}</div>
      <small>Historical origin totals are not added to group totals. Group-level SOB is unknown until imported. Source-reported attainment is retained when supplied.</small>
    </section>
    <section className="panel sob-panel"><div className="sob-section-head"><div><h3>Quarterly SOB percentage history</h3><small>First observed allocations and revised percentages; never overwritten</small></div><span className="sob-count">{view.revisions.length} observations</span></div>
      {view.revisions.length?<div className="sob-table-wrap scroll"><table><thead><tr>{["FY quarter","Movement","Group","Observed on","Previous SOB","Revised SOB","Change (pp)","Source"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{view.revisions.map(({snapshot:v,previous,quarter:q})=><tr key={v.id}><td>{q}</td><td>{v.cluster}</td><td>{v.group}</td><td>{v.asOf}</td><td>{pct(previous)}</td><td><b>{pct(v.sobPercent)}</b></td><td>{previous===undefined||v.sobPercent===undefined?"—":signed(v.sobPercent-previous)}</td><td>{v.file}</td></tr>)}</tbody></table></div>:<div className="sob-empty">No group-level allocation history in the selected period.</div>}
      <SnapshotArchive key={[month,period,origin,group,asOf].join("|")} history={view.history}/>
      <small>Observed dates do not imply an official effective date. Earlier records remain available by changing the reporting period or cutoff.</small>
    </section>
    <SobForecast snapshots={all} today={today}/>
  </div>;
}


