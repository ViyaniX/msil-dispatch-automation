"use client";
import {useEffect,useMemo,useState,type FormEvent,type ReactNode} from "react";
import {Download,Plus,Search,Truck,CalendarDays,ClipboardCheck,Clock3,Wallet,LayoutDashboard,ArrowUpRight,TriangleAlert} from "lucide-react";
import {billing,displayDate,type Job} from "../lib/cns-model";
import {dispatchData,type ArchiveRow} from "../lib/dispatch-data";
import {fiscal} from "../lib/monthly";
import {canManageOperations,carrierKey,dateOk,deliveryKey,deliveryStatus,fleetKey,fleetStatuses,isMatched,operationsEntries,paymentKey,projectTrips,targetKey,targetReport,tripKey,type FleetInput,type OperationsInput,type Origin,type PaymentInput,type TripMovement} from "../lib/operations";
import {request,type Save,type Workspace} from "./cns-import";
import {Dialog,Empty,message} from "./ui";
import type {Sheet} from "../lib/cns-reports";
import {overviewCns,overviewTrend} from "../lib/overall-overview";
import "./operations.css";

export const opsPages=[
  {id:8,label:"Overall Overview",Icon:LayoutDashboard},
  {id:9,label:"Dedicated Fleet",Icon:Truck},
  {id:10,label:"Daily Target vs Achievement",Icon:CalendarDays},
  {id:11,label:"Pending POD",Icon:ClipboardCheck},
  {id:12,label:"On-Time Delivery",Icon:Clock3},
  {id:13,label:"Freight & Billing",Icon:Wallet},
];
type Props=Workspace&{save:Save;today:string;page:number;navigate:(page:number)=>void;openCns:(page:0|4,from:string,to:string,origin:string)=>void};
const money=(n:number|null)=>n===null?"—":new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(n/100);
const number=(n:number)=>n.toLocaleString("en-IN");
const ratio=(n:number|null)=>n===null?"—":n.toFixed(1)+"%";
const date=(s:string)=>displayDate(s)||"—";
const safe=(v:string|number)=>typeof v==="string"&&/^[\s]*[=+@-]/.test(v)?"'"+v:v;
const includes=(query:string,values:unknown[])=>!query||values.join(" ").toLowerCase().includes(query.trim().toLowerCase());
const size=30;
function Table({name,heads,rows}:{name:string;heads:string[];rows:{key:string;cells:ReactNode[]}[]}){
  const [page,setPage]=useState(0);
  const pages=Math.max(1,Math.ceil(rows.length/size)),p=Math.min(page,pages-1);
  return <section className="panel ops-table">
    <div className="cn-tools between"><h3>{name}</h3><small>{number(rows.length)} records</small></div>
    <div className="scroll cn-table" role="region" aria-label={name+" scroll area"} tabIndex={0}><table aria-label={name}><thead><tr>{heads.map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.slice(p*size,(p+1)*size).map(r=><tr key={r.key}>{r.cells.map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table></div>
    {!rows.length&&<Empty>No matching records. Import dispatch files or add a verified tracker entry.</Empty>}
    <div className="cn-tools between"><button type="button" className="outline" disabled={!p} onClick={()=>setPage(p-1)}>Previous</button><small>Page {p+1} of {pages}</small><button type="button" className="outline" disabled={p===pages-1} onClick={()=>setPage(p+1)}>Next</button></div>
  </section>;
}
function Metric({label,value,detail,onClick}:{label:string;value:ReactNode;detail:string;onClick?:()=>void}){
  const content=<><small>{label}{onClick&&<ArrowUpRight size={15} aria-hidden="true"/>}</small><strong>{value}</strong><span>{detail}</span></>;
  return onClick?<button className="ops-metric panel" onClick={onClick}>{content}</button>:<div className="ops-metric panel">{content}</div>;
}
function Status({value}:{value:string}){return <span className={"ops-status "+(/^(Received|Available|On time|Bill Prepared)$/.test(value)?"ops-good":/Late|Overdue|Review|Maintenance|Pending|unrecorded|not recorded/i.test(value)?"ops-warn":"")}>{value}</span>;}
function EditEntry({entry,today,save,close}:{entry:OperationsInput;today:string;save:(v:OperationsInput)=>Promise<void>;close:()=>void}){
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const heading=entry.kind==="opsFleet"?"Dedicated fleet record":entry.kind==="opsTarget"?"Internal daily target":entry.kind==="opsDelivery"?"Delivery and POD record":"Payment receipt record";
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const f=new FormData(e.currentTarget),get=(k:string)=>String(f.get(k)||"");
    let next:OperationsInput;
    if(entry.kind==="opsFleet")next={kind:entry.kind,vehicle:get("vehicle"),home:get("origin") as Origin,status:get("status") as FleetInput["status"],capacity:get("capacity")?Number(get("capacity")):null,note:get("note")};
    else if(entry.kind==="opsTarget")next={kind:entry.kind,day:get("day"),origin:get("origin") as Origin,target:Number(get("target")),reference:get("reference")};
    else if(entry.kind==="opsDelivery")next={kind:entry.kind,origin:entry.origin,trip:entry.trip,expected:get("expected"),actual:get("actual"),pod:get("pod"),note:get("note")};
    else next={kind:entry.kind,trip:entry.trip,code:entry.code,cns:entry.cns,status:get("status") as PaymentInput["status"],amountPaise:Math.round(Number(get("amount"))*100),paid:get("paid"),reference:get("reference")};
    setError("");setBusy(true);try{await save(next);close();}catch(err){setError(message(err));}finally{setBusy(false);}
  }
  const originSelect=(o:Origin)=><label>Origin<select name="origin" defaultValue={o}><option>BID</option><option>TVPB</option></select></label>;
  return <Dialog title={heading} close={close}>
    <form className="ops-form" onSubmit={submit}>
      {entry.kind==="opsFleet"?<>
        <label>Carrier registration<input name="vehicle" required maxLength={25} defaultValue={entry.vehicle} readOnly={!!entry.vehicle} placeholder="Vehicle registration"/></label>
        {originSelect(entry.home)}
        <label>Current reported status<select name="status" defaultValue={entry.status}>{fleetStatuses.map(v=><option key={v}>{v}</option>)}</select></label>
        <label>Capacity (CBUs, optional)<input name="capacity" type="number" min={1} max={100} step={1} defaultValue={entry.capacity??""}/></label>
        <label>Remarks<input name="note" maxLength={250} defaultValue={entry.note}/></label>
        <small>Register only verified Transystem dedicated vehicles. Status is manually reported, not live GPS.</small>
      </>:entry.kind==="opsTarget"?<>
        <label>Plan date<input name="day" required type="date" defaultValue={entry.day} readOnly/></label><label>Origin<input name="origin" defaultValue={entry.origin} readOnly/></label>
        <label>Internal target (CBUs)<input name="target" required type="number" min={0} max={100000} step={1} defaultValue={entry.target}/></label>
        <label>Approved plan reference<input name="reference" required maxLength={150} defaultValue={entry.reference}/></label>
        <small>Internal dispatch plan only. This does not replace official MSIL SOB targets.</small>
      </>:entry.kind==="opsDelivery"?<>
        <strong>{entry.origin} · Trip {entry.trip}</strong>
        <label>Expected delivery date<input name="expected" type="date" defaultValue={entry.expected}/></label>
        <label>Actual delivery date<input name="actual" type="date" max={today} defaultValue={entry.actual}/></label>
        <label>POD received date<input name="pod" type="date" max={today} defaultValue={entry.pod}/></label>
        <label>Remarks / evidence reference<input name="note" maxLength={250} defaultValue={entry.note}/></label>
        <small>Leave unverified dates blank. Dates apply to this physical movement only, not a separate onward CNS.</small>
      </>:<>
        <strong>Trip {entry.trip} · {entry.code} · {entry.cns}</strong>
        <label>Payment status<select name="status" defaultValue={entry.status}><option>Pending</option><option>Partial</option><option>Received</option></select></label>
        <label>Total recorded receipts (₹)<input name="amount" type="number" min={0} max={10000000000} step="0.01" required defaultValue={entry.amountPaise/100}/></label>
        <label>Latest receipt date<input name="paid" type="date" max={today} defaultValue={entry.paid}/></label>
        <label>Receipt / statement reference<input name="reference" maxLength={150} defaultValue={entry.reference}/></label>
        <small>Record the cumulative received amount, not an additional payment. ERP bill flags alone do not prove payment.</small>
      </>}
      {error&&<p className="error" role="alert">{error}</p>}
      <div className="cn-tools"><button className="primary" disabled={busy} type="submit">{busy?"Saving…":"Save record"}</button><button className="outline" disabled={busy} type="button" onClick={close}>Cancel</button></div>
    </form>
  </Dialog>;
}

export function OperationsWorkspace({state,rights,save,today,page,navigate,openCns}:Props){
  const [archive,setArchive]=useState<ArchiveRow[]>(),[loadError,fail]=useState(""),[archiveAttempt,retryArchive]=useState(0);
  const [query,search]=useState(""),[origin,chooseOrigin]=useState(""),[filterState,setFilterState]=useState({page,value:"All"}),[editing,edit]=useState<OperationsInput>();
  const filter=filterState.page===page?filterState.value:"All";
  function chooseFilter(value:string,targetPage=page){setFilterState({page:targetPage,value});}
  const [trendMode,setTrendMode]=useState<"Volume"|"Share">("Volume");
  const [planDay,setPlanDay]=useState(today),[from,setFrom]=useState(fiscal(today.slice(0,7))+"-04-01"),[to,setTo]=useState(today);
  const [exporting,setExporting]=useState(false),[error,setError]=useState("");
  useEffect(()=>{let live=true;request<{rows:ArchiveRow[]}>({op:"dispatchArchive"}).then(v=>{if(live)setArchive(v.rows);}).catch(e=>{if(live)fail(message(e));});return ()=>{live=false;};},[archiveAttempt]);
  const all=useMemo(()=>archive||loadError?dispatchData(state,archive??[],today):[],[state,archive,loadError,today]);
  const entries=useMemo(()=>operationsEntries(state),[state]);
  const trips=useMemo(()=>projectTrips(all),[all]);
  const jobs=useMemo(()=>Object.values(state.jobs).filter(j=>j.active),[state.jobs]);
  const fleetIndex=useMemo(()=>new Map(entries.fleet.map(v=>[fleetKey(v.vehicle),v])),[entries.fleet]);
  const deliveryIndex=useMemo(()=>new Map(entries.deliveries.map(v=>[v.id,v])),[entries.deliveries]);
  const paymentIndex=useMemo(()=>new Map(entries.payments.map(v=>[v.id,v])),[entries.payments]);
  const targetIndex=useMemo(()=>new Map(entries.targets.map(v=>[v.id,v])),[entries.targets]);
  const writable=canManageOperations(rights),admin=rights.role==="Admin";
  const inOrigin=(o:string)=>!origin||o===origin;
  const rangeValid=dateOk(from)&&dateOk(to)&&from<=to&&to<=today;
  const actual=useMemo(()=>targetReport(all,entries.targets,from,to,origin),[all,entries.targets,from,to,origin]);
  const todayActual=useMemo(()=>targetReport(all,entries.targets,today,today,origin),[all,entries.targets,today,origin]);
  const cns=useMemo(()=>overviewCns(jobs,from,to,origin),[jobs,from,to,origin]);
  const trend=useMemo(()=>overviewTrend(all,from,to,origin),[all,from,to,origin]);
  const peak=Math.max(1,...trend.map(m=>m.BID+m.TVPB));
  const fyActual=useMemo(()=>targetReport(all,entries.targets,fiscal(today.slice(0,7))+"-04-01",today,origin),[all,entries.targets,today,origin]);
  const observed=useMemo(()=>{
    const records=new Map<string,{trips:Set<string>;origins:Set<string>;last:string;cbus:number}>();
    for(const r of all){if(!r.vehicle)continue;const k=carrierKey(r.vehicle);let v=records.get(k);if(!v){v={trips:new Set(),origins:new Set(),last:"",cbus:0};records.set(k,v);}
      v.origins.add(r.cluster);const day=r.dispatch;if(day&&day<=today&&day>v.last&&r.confirmed)v.last=day;
      if(day>=from&&day<=to&&r.confirmed&&(!origin||r.cluster===origin)){if(r.trip)v.trips.add(tripKey(r.cluster,r.trip));v.cbus++;}
    }return records;
  },[all,today,from,to,origin]);
  const fleetRows=useMemo(()=>[...new Set([...observed.keys(),...entries.fleet.map(v=>carrierKey(v.vehicle))])].sort().map(vehicle=>({vehicle,master:fleetIndex.get(fleetKey(vehicle)),observed:observed.get(vehicle)})),[observed,entries.fleet,fleetIndex]);
  const podSource=useMemo(()=>{
    const values=new Map<string,Set<string>>();
    for(const j of jobs)if(j.origin==="TVPB"&&j.secondaryInfo?.matched&&dateOk(j.secondaryInfo.podDate)&&j.secondaryInfo.podDate<=today){
      const key=tripKey(j.origin,j.trip),set=values.get(key)||new Set<string>();set.add(j.secondaryInfo.podDate);values.set(key,set);
    }return values;
  },[jobs,today]);
  const tracked=useMemo(()=>trips.map(t=>{
    const entry=deliveryIndex.get(deliveryKey(t.origin,t.trip)),source=podSource.get(t.key);
    const sourcePod=source?.size===1?[...source][0]:"";
    const dates={expected:entry?.expected||"",actual:entry?.actual||"",pod:entry?.pod||sourcePod};
    return {t,entry,sourcePod,...dates,...deliveryStatus(dates,today,t.review||!!source&&source.size>1||!!entry?.pod&&!!sourcePod&&entry.pod!==sourcePod)};
  }),[trips,deliveryIndex,podSource,today]);
  const scopedTracks=tracked.filter(r=>inOrigin(r.t.origin));
  // POD open items span all months; OTD and billing use the selected reporting dates.
  const otd= scopedTracks.filter(r=>r.t.dispatch>=from&&r.t.dispatch<=to);
  const comparable=otd.filter(r=>r.comparable),onTime=comparable.filter(r=>r.onTime).length;
  const overdue= scopedTracks.filter(r=>r.over30);
  const billingRows=jobs.filter(j=>inOrigin(j.origin)&&((j.created||j.dispatch)>=from&&(j.created||j.dispatch)<=to)).map(j=>({j,p:paymentIndex.get(paymentKey(j.trip,j.code,j.cns)),flag:billing(j,state.settings)}));
  const freightKnown=billingRows.filter(r=>r.j.amount!==null);
  const freightTotal=freightKnown.reduce((s,r)=>s+(r.j.amount??0),0);
  const received=billingRows.reduce((s,r)=>s+(r.p?.amountPaise??0),0);
  const matched=billingRows.filter(r=>isMatched(r.j));
  const scopedFleet=fleetRows.filter(r=>!origin||r.master?.home===origin||r.observed?.origins.has(origin));
  const dedicated=scopedFleet.filter(r=>r.master&&r.master.status!=="Retired");
  function move(p:number){chooseFilter("All",p);edit(undefined);navigate(p);}
  function editDelivery(t:TripMovement){const e=deliveryIndex.get(deliveryKey(t.origin,t.trip)),src=podSource.get(t.key);edit(e??{kind:"opsDelivery",origin:t.origin,trip:t.trip,expected:t.expectedSource,actual:"",pod:src?.size===1?[...src][0]:"",note:""});}
  function editPayment(j:Job){edit(paymentIndex.get(paymentKey(j.trip,j.code,j.cns))??{kind:"opsPayment",trip:j.trip,code:j.code,cns:j.cns,status:"Pending",amountPaise:0,paid:"",reference:""});}
  function editTarget(o:Origin,d:string){edit(targetIndex.get(targetKey(o,d))??{kind:"opsTarget",origin:o,day:d,target:0,reference:""});}
  const dailyRows=useMemo(()=>{
    const days=new Set<string>();
    for(const k of actual.daily.keys()){const [,o,d]=JSON.parse(k.slice(4)) as [string,string,string];if(!origin||o===origin)days.add(d);}
    for(const t of entries.targets)if(t.day>=from&&t.day<=to&&(!origin||t.origin===origin))days.add(t.day);
    if(planDay>=from&&planDay<=to)days.add(planDay);
    return [...days].sort().reverse().flatMap(day=>(origin?[origin as Origin]:["BID","TVPB"] as Origin[]).map(o=>({day,origin:o,plan:targetIndex.get(targetKey(o,day)),actual:actual.daily.get(targetKey(o,day))||0})));
  },[actual.daily,entries.targets,from,to,origin,planDay,targetIndex]);
  const visibleFleet=scopedFleet.filter(r=>includes(query,[r.vehicle,r.master?.home,r.master?.status,r.master?.note,...(r.observed?.origins??[])])&&(filter==="All"||filter==="Dedicated"&&!!r.master&&r.master.status!=="Retired"||filter==="Unverified"&&!r.master||filter===r.master?.status));
  const visiblePlans=dailyRows.filter(r=>includes(query,[r.day,r.origin,r.plan?.reference])&&(filter==="All"||filter==="Planned"&&!!r.plan||filter==="Missing target"&&!r.plan));
  const visibleTracks=(page===11?scopedTracks:otd).filter(r=>includes(query,[r.t.trip,r.t.origin,...r.t.carriers,...r.t.loads,...r.t.destinations,...r.t.vins,r.podStatus,r.status])&&(filter==="All"||page===11&&(filter==="Over 30 days"&&r.over30||filter==="POD not recorded"&&r.podStatus==="POD not recorded"||filter===r.podStatus)||page===12&&(filter===r.status||filter==="Missing dates"&&!r.comparable)));
  const visibleBilling=billingRows.filter(r=>includes(query,[r.j.trip,r.j.cns,r.j.code,r.j.customer,r.j.primary,r.j.consignee,r.flag,r.p?.reference])&&(filter==="All"||filter==="ERP matched"&&isMatched(r.j)||filter==="Freight missing"&&r.j.amount===null||filter===(r.p?.status||"Not recorded")||filter===r.flag));
  const sheets:Record<number,()=>Sheet>={
    9:()=>({name:"Dedicated fleet",header:["Carrier","Registration status","Home origin","Reported status","Capacity CBUs","Last confirmed dispatch","Period confirmed CBUs","Period trips","Remarks"],rows:visibleFleet.map(r=>[r.vehicle,r.master?"Registered":"Unverified",r.master?.home||"",r.master?.status||"",r.master?.capacity??"",r.observed?.last||"",r.observed?.cbus||0,r.observed?.trips.size||0,r.master?.note||""])}),
    10:()=>({name:"Daily internal plan",header:["Date","Origin","Target CBUs","Confirmed CBUs","Variance","Attainment %","Plan source"],rows:visiblePlans.map(r=>[r.day,r.origin,r.plan?.target??"",r.actual,r.plan?r.actual-r.plan.target:"",r.plan?.target?100*r.actual/r.plan.target:"",r.plan?.reference||""])}),
    11:()=>({name:"POD tracking",header:["Origin","Trip","Carrier","Destination","Actual delivery","POD received","POD status","Age days","Remarks"],rows:visibleTracks.map(r=>[r.t.origin,r.t.trip,r.t.carriers.join(", "),r.t.destinations.join(", "),r.actual,r.pod,r.podStatus,r.age??"",r.entry?.note||""])}),
    12:()=>({name:"Delivery tracking",header:["Origin","Trip","Carrier","Destination","Expected","Actual","Delivery status","Remarks"],rows:visibleTracks.map(r=>[r.t.origin,r.t.trip,r.t.carriers.join(", "),r.t.destinations.join(", "),r.expected,r.actual,r.status,r.entry?.note||""])}),
    13:()=>({name:"Freight and billing",header:["Origin","Trip","ERP code","CNS","CNS date","Freight INR","ERP status","Bill flag","Payment status","Recorded receipt INR","Receipt date","Reference"],rows:visibleBilling.map(({j,p,flag})=>[j.origin,j.trip,j.code,j.cns,j.created,j.amount===null?"":j.amount/100,j.erp,flag,p?.status||"Not recorded",p?p.amountPaise/100:"",p?.paid||"",p?.reference||""])}),
  };
  async function exportData(){
    if(!sheets[page])return;setExporting(true);setError("");
    try{const sheet=sheets[page]();sheet.rows=sheet.rows.map(row=>row.map(safe));const {workbook,download}=await import("../lib/cns-export");const file="TLI_"+sheet.name.replace(/\W+/g,"_")+"_"+today+".xlsx";const buffer=await (await workbook([sheet],Date.now())).xlsx.writeBuffer();await save({op:"export",file,reason:"Local operations report"});download(new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),file);}
    catch(e){setError(message(e));}finally{setExporting(false);}
  }
  if(loadError&&page!==8)return <p className="error" role="alert">Dispatch archive unavailable: {loadError}. <button className="link" onClick={()=>{fail("");retryArchive(a=>a+1);}}>Retry</button></p>;
  if(!archive&&!loadError)return <p role="status">Loading operation records…</p>;
  const options=page===9?["Dedicated","Unverified",...fleetStatuses]:page===10?["Planned","Missing target"]:page===11?["Over 30 days","POD not recorded","Received","Delivery date unknown","Review movement"]:page===12?["On time","Late delivered","Overdue · delivery unrecorded","Missing dates","Review movement"]:["ERP matched","Freight missing","Bill Prepared","ERP Billing Pending","Not recorded","Pending","Partial","Received"];
  const searchHits=query.trim()?[
    ...scopedFleet.filter(r=>includes(query,[r.vehicle])).slice(0,8).map(r=>({key:"f"+r.vehicle,title:r.vehicle,detail:r.master?.status||"Observed carrier · unverified",page:9})),
    ...scopedTracks.filter(r=>includes(query,[r.t.trip,...r.t.carriers,...r.t.loads,...r.t.destinations,...r.t.vins])).slice(0,8).map(r=>({key:r.t.key,title:r.t.trip,detail:r.t.origin+" · "+r.t.destinations.join(", "),page:11})),
    ...billingRows.filter(r=>includes(query,[r.j.trip,r.j.cns,r.j.code,r.j.customer,r.j.consignee])).slice(0,8).map(r=>({key:paymentKey(r.j.trip,r.j.code,r.j.cns),title:r.j.cns||r.j.trip,detail:r.j.origin+" · "+r.j.code, page:13})),
  ]:[];
  return <div className="ops cn-stack">
    <section className="panel ops-toolbar">
      <div className="cn-tools"><label className="ops-search"><Search size={16}/><input aria-label="Search operations records" type="search" placeholder="Trip, carrier, VIN, CNS, dealer…" value={query} onChange={e=>search(e.target.value)}/></label>
        <label>Origin<select value={origin} onChange={e=>chooseOrigin(e.target.value)}><option value="">Both origins</option><option>BID</option><option>TVPB</option></select></label>
        <label>From<input type="date" max={today} value={from} onChange={e=>setFrom(e.target.value)}/></label>
        <label>To<input type="date" max={today} value={to} onChange={e=>setTo(e.target.value)}/></label>
        {page!==8&&<label>Status<select value={options.includes(filter)?filter:"All"} onChange={e=>chooseFilter(e.target.value)}><option>All</option>{options.map(v=><option key={v}>{v}</option>)}</select></label>}
        <button className="link" onClick={()=>{search("");chooseOrigin("");chooseFilter("All");setFrom(fiscal(today.slice(0,7))+"-04-01");setTo(today);}}>Reset filters</button>
        {page!==8&&<button className="outline" disabled={exporting||!rangeValid} onClick={exportData}><Download size={16}/>{exporting?"Preparing…":"Export Excel"}</button>}
      </div>
      {page===8&&<div className="cn-tools overview-period">
        <button className="outline" aria-pressed={from===today&&to===today} onClick={()=>{setFrom(today);setTo(today);}}>Today</button>
        <button className="outline" aria-pressed={from===today.slice(0,7)+"-01"&&to===today} onClick={()=>{setFrom(today.slice(0,7)+"-01");setTo(today);}}>This month</button>
        <button className="outline" aria-pressed={from===fiscal(today.slice(0,7))+"-04-01"&&to===today} onClick={()=>{setFrom(fiscal(today.slice(0,7))+"-04-01");setTo(today);}}>Financial year</button>
      </div>}
      <small>{page===11?"POD ageing is as of today and includes all dispatch periods.":page===13?"Period uses CNS date, or dispatch date when CNS is not created.":page===9?"Fleet master is independent of dates; activity uses the selected period.":"Actuals count only confirmed CBU records with dispatch dates."}</small>
    </section>
    {loadError&&page===8&&<div className="overview-notice" role="alert"><TriangleAlert size={18}/><span>Historical dispatch data could not load. Dispatch, fleet activity and delivery figures below cover live imports only.</span><button className="link" onClick={()=>{fail("");retryArchive(a=>a+1);}}>Retry archive</button></div>}
    {!rangeValid&&<p className="error" role="alert">Choose a valid date range ending no later than today.</p>}
    {error&&<p className="error" role="alert">{error}</p>}
    {rangeValid&&(page===8?<div className="overview cn-stack">
      <div className="overview-heading portal-period"><div><strong>Reporting period</strong><small>{date(from)} – {date(to)} · {origin||"BID + TVPB"} · Current status</small></div><button className="outline" onClick={()=>openCns(0,from,to,origin)}>CNS dashboard <ArrowUpRight size={15}/></button></div>
      <div className="overview-kpis">
        <Metric label="Confirmed dispatch" value={number(actual.actual)} detail="CBUs · selected period" onClick={()=>move(10)}/>
        <Metric label="CNS created" value={number(cns.created)} detail={number(cns.required)+" required · dispatch cohort"} onClick={()=>openCns(0,from,to,origin)}/>
        <Metric label="ERP matched CNS" value={number(cns.matched)} detail={number(cns.verification+cns.exception)+" created, not matched"} onClick={()=>openCns(0,from,to,origin)}/>
        <Metric label="On-time delivery" value={ratio(comparable.length?onTime*100/comparable.length:null)} detail={number(comparable.length)+" / "+number(otd.length)+" comparable movements"} onClick={()=>move(12)}/>
      </div>
      {query.trim()?<section className="panel ops-results"><h3>Search results</h3>{searchHits.length?searchHits.map(r=><button className="outline" key={r.key} onClick={()=>move(r.page)}><strong>{r.title}</strong><small>{r.detail}</small></button>):<Empty>No matching operational records.</Empty>}</section>:null}
      <div className="overview-layout">
        <section className="panel overview-panel">
          <div className="overview-heading"><h3>Dispatch trend</h3><button className="link" onClick={()=>move(10)}>View plan <ArrowUpRight size={14}/></button></div>
          <div className="portal-chart-mode" role="group" aria-label="Dispatch chart display">
            {(["Volume","Share"] as const).map(mode=><button type="button" key={mode} aria-pressed={trendMode===mode} onClick={()=>setTrendMode(mode)}>{mode}</button>)}
          </div>
          <div className="overview-legend"><span><i className="overview-bid"/>BID · Primary</span><span><i className="overview-tvp"/>TVPB · Secondary</span><small>{trendMode==="Volume"?"Confirmed CBUs":"Share of monthly CBUs"} · latest 12 months in selection</small></div>
          <div className="overview-chart" role="group" aria-label="Monthly confirmed dispatch">
            {trend.map(m=><div className="overview-chart-row" key={m.month}>
              <span>{new Date(m.month+"-01T00:00:00Z").toLocaleDateString("en-IN",{month:"short",year:"2-digit",timeZone:"UTC"})}</span>
              <div className="overview-bar" title={m.month+": BID "+number(m.BID)+", TVPB "+number(m.TVPB)} aria-hidden="true"><i className="overview-bid" style={{width:100*m.BID/(trendMode==="Volume"?peak:Math.max(1,m.BID+m.TVPB))+"%"}}/><i className="overview-tvp" style={{width:100*m.TVPB/(trendMode==="Volume"?peak:Math.max(1,m.BID+m.TVPB))+"%"}}/></div>
              <strong title={"BID "+number(m.BID)+" · TVPB "+number(m.TVPB)}>{trendMode==="Volume"?number(m.BID+m.TVPB):m.BID+m.TVPB?ratio(100*m.BID/(m.BID+m.TVPB))+" BID":"—"}</strong><span className="overview-sr">BID {m.BID}, TVPB {m.TVPB}</span>
            </div>)}
          </div>
          <div className="overview-pair">
            <div><small>Today · confirmed</small><strong>{number(todayActual.actual)}</strong><small>{todayActual.configured?number(todayActual.planTotal)+" internal target":"No plan recorded"}</small></div>
            <div><small>FY · confirmed</small><strong>{number(fyActual.actual)}</strong><small>{fyActual.configured?ratio(fyActual.attainment)+" on planned origin-days":"No target coverage"}</small></div>
          </div>
          <div className="overview-detail"><span>Selected period internal plan</span><strong>{actual.configured?number(actual.planTotal)+" CBUs":"Not recorded"}</strong></div>
          <div className="overview-detail"><span>Attainment on planned dates</span><strong>{ratio(actual.attainment)}</strong></div>
        </section>
        <section className="panel overview-panel">
          <div className="overview-heading"><h3>CNS completion & reconciliation</h3><button className="link" onClick={()=>openCns(0,from,to,origin)}>View CNS <ArrowUpRight size={14}/></button></div>
          <div className="overview-rate"><strong>{ratio(cns.creationRate)}</strong><span>Creation rate</span></div>
          <div className="overview-progress" role="img" aria-label={cns.required?number(cns.created)+" created out of "+number(cns.required)+" required":"No CNS requirements in selected period"}>
            {cns.required>0&&<i style={{width:100*cns.created/cns.required+"%"}}/>}
          </div>
          <div className="overview-pair"><div><small>Pending CNS</small><strong>{number(cns.pending)}</strong></div><div><small>ERP exceptions</small><strong>{number(cns.exception)}</strong></div></div>
          <div className="scroll cn-table overview-movement" role="region" tabIndex={0} aria-label="CNS movement breakdown"><table><thead><tr><th>Movement</th><th>Required</th><th>Created</th><th>Matched</th></tr></thead><tbody>{cns.groups.map(g=><tr key={g.label}><td>{g.label}</td><td>{number(g.required)}</td><td>{number(g.created)}</td><td>{number(g.matched)}</td></tr>)}</tbody></table></div>
          <small>CNS cohort uses recorded dispatch dates and current status. {number(cns.undated)} undated requirements excluded.</small>
        </section>
      </div>
      <div className="overview-bottom">
        <section className="panel overview-panel"><div className="overview-heading"><h3>Dedicated fleet</h3><button className="link" onClick={()=>move(9)}>Fleet <ArrowUpRight size={14}/></button></div><div className="overview-big">{number(dedicated.length)} <small>registered active</small></div>
          <div className="overview-detail"><span>Reported available</span><strong>{number(dedicated.filter(r=>r.master?.status==="Available").length)}</strong></div>
          <div className="overview-detail"><span>On trip</span><strong>{number(dedicated.filter(r=>r.master?.status==="On trip").length)}</strong></div>
          <div className="overview-detail"><span>Maintenance / off duty</span><strong>{number(dedicated.filter(r=>r.master?.status==="Maintenance"||r.master?.status==="Off duty").length)}</strong></div>
          <div className="overview-detail"><span>Observed, not registered</span><strong>{number(scopedFleet.filter(r=>!r.master).length)}</strong></div>
        </section>
        <section className="panel overview-panel"><div className="overview-heading"><h3>Delivery & POD</h3><button className="link" onClick={()=>move(11)}>POD <ArrowUpRight size={14}/></button></div><div className="overview-big">{number(overdue.length)} <small>POD age &gt; 30 days</small></div>
          <div className="overview-detail"><span>Late delivered · period</span><strong>{number(comparable.length-onTime)}</strong></div>
          <div className="overview-detail"><span>Delivery not comparable · period</span><strong>{number(otd.length-comparable.length)}</strong></div>
          <div className="overview-detail"><span>POD not recorded · all periods</span><strong>{number(scopedTracks.filter(r=>r.podStatus==="POD not recorded").length)}</strong></div>
          <button className="outline" onClick={()=>{move(11);chooseFilter("Over 30 days",11);}}>View aged PODs</button>
        </section>
        <section className="panel overview-panel"><div className="overview-heading"><h3>Freight & billing</h3><button className="link" onClick={()=>move(13)}>Billing <ArrowUpRight size={14}/></button></div><div className="overview-big">{money(freightKnown.length?freightTotal:null)} <small>recorded freight</small></div>
          <div className="overview-detail"><span>ERP bill prepared</span><strong>{number(billingRows.filter(r=>r.flag==="Bill Prepared").length)}</strong></div>
          <div className="overview-detail"><span>Billing pending</span><strong>{number(billingRows.filter(r=>r.flag==="ERP Billing Pending").length)}</strong></div>
          <div className="overview-detail"><span>Recorded receipts</span><strong>{money(billingRows.some(r=>r.p?.amountPaise)?received:null)}</strong></div>
          <small>Period uses CNS date or dispatch when uncreated. Freight is not confirmed payment.</small>
        </section>
      </div>
      <section className="panel overview-panel"><h3>Requires attention</h3><div className="overview-attention">
        <button className="outline" onClick={()=>openCns(0,from,to,origin)}><span>Pending CNS</span><strong>{number(cns.pending)}</strong><ArrowUpRight size={16}/></button>
        <button className="outline" onClick={()=>openCns(4,from,to,origin)}><span>ERP exceptions</span><strong>{number(cns.exception)}</strong><ArrowUpRight size={16}/></button>
        <button className="outline" onClick={()=>{move(11);chooseFilter("Over 30 days",11);}}><span>POD above 30 days</span><strong>{number(overdue.length)}</strong><ArrowUpRight size={16}/></button>
        <button className="outline" onClick={()=>{move(12);chooseFilter("Missing dates",12);}}><span>Delivery data to review</span><strong>{number(otd.length-comparable.length)}</strong><ArrowUpRight size={16}/></button>
      </div></section>
    </div>:page===9?<><div className="ops-grid">
      <Metric label="Registered dedicated" value={number(dedicated.length)} detail="Excludes retired vehicles"/>
      <Metric label="Reported available" value={number(dedicated.filter(r=>r.master?.status==="Available").length)} detail="Manually maintained status"/>
      <Metric label="Observed, unverified" value={number(scopedFleet.filter(r=>!r.master).length)} detail="Not counted as dedicated"/>
    </div>{writable&&<button className="primary ops-add" onClick={()=>edit({kind:"opsFleet",vehicle:"",home:origin==="TVPB"?"TVPB":"BID",status:"Unknown",capacity:null,note:""})}><Plus size={16}/>Add dedicated vehicle</button>}
    <Table key={"fleet"+query+filter+origin} name="Fleet register" heads={["Carrier","Home / observed origin","Status","Capacity CBUs","Last confirmed dispatch","Period trips / CBUs","Action"]} rows={visibleFleet.map(r=>({key:r.vehicle,cells:[r.vehicle,r.master?.home||[...(r.observed?.origins??[])].join(", "),<Status key="status" value={r.master?.status||"Unverified"}/>,r.master?.capacity??"—",date(r.observed?.last||""),number(r.observed?.trips.size||0)+" / "+number(r.observed?.cbus||0),writable?<button key="action" className="link" onClick={()=>edit(r.master??{kind:"opsFleet",vehicle:r.vehicle,home:r.observed?.origins.has("TVPB")&&!r.observed.origins.has("BID")?"TVPB":"BID",status:"Unknown",capacity:null,note:""})}>{r.master?"Edit":"Register dedicated"}</button>:"—"]}))}/>
    </>:page===10?<><div className="ops-grid">
      <Metric label="Confirmed CBUs" value={number(actual.actual)} detail="All selected dispatch dates"/>
      <Metric label="Internal target" value={actual.configured?number(actual.planTotal):"—"} detail={actual.configured+" configured origin-days"}/>
      <Metric label="Actual on planned days" value={actual.configured?number(actual.comparable):"—"} detail="Comparable scope only"/>
      <Metric label="Variance / attainment" value={actual.variance===null?"—":number(actual.variance)} detail={ratio(actual.attainment)}/>
    </div>{writable&&<div className="panel cn-tools"><label>Plan date<input type="date" max={today} value={planDay} onChange={e=>setPlanDay(e.target.value)}/></label><button className="primary" disabled={!dateOk(planDay)} onClick={()=>editTarget("BID",planDay)}>Set BID target</button><button className="outline" disabled={!dateOk(planDay)} onClick={()=>editTarget("TVPB",planDay)}>Set TVPB target</button></div>}
    <Table key={"target"+query+filter+origin+from+to} name="Internal daily plan and achievement" heads={["Date","Origin","Target","Confirmed CBUs","Variance","Attainment","Reference","Action"]} rows={visiblePlans.map(r=>({key:targetKey(r.origin,r.day),cells:[date(r.day),r.origin,r.plan?.target??"—",r.actual,r.plan?r.actual-r.plan.target:"—",r.plan?.target?ratio(100*r.actual/r.plan.target):"—",r.plan?.reference||"—",writable?<button key="edit" className="link" onClick={()=>editTarget(r.origin,r.day)}>{r.plan?"Edit target":"Set target"}</button>:"—"]}))}/>
    </>:page===11||page===12?<><div className="ops-grid">{page===11?<>
      <Metric label="Age > 30 days" value={number(overdue.length)} detail="Delivered; POD not recorded"/>
      <Metric label="POD received" value={number(scopedTracks.filter(r=>r.podStatus==="Received").length)} detail="Manual or matched TVPB source date"/>
      <Metric label="POD not recorded" value={number(scopedTracks.filter(r=>r.podStatus==="POD not recorded").length)} detail="Delivery date known"/>
      <Metric label="Unknown delivery date" value={number(scopedTracks.filter(r=>r.podStatus==="Delivery date unknown").length)} detail="Not classified as overdue"/>
    </>:<>
      <Metric label="On-time delivery" value={ratio(comparable.length?onTime*100/comparable.length:null)} detail={comparable.length+" comparable movements"}/>
      <Metric label="On time" value={number(onTime)} detail="Actual on or before expected"/>
      <Metric label="Late delivered" value={number(comparable.length-onTime)} detail="Actual after expected"/>
      <Metric label="Not comparable" value={number(otd.length-comparable.length)} detail="Missing dates or movement review"/>
    </>}</div>
    <Table key={String(page)+query+filter+origin+from+to} name={page===11?"POD ageing register":"Delivery performance register"} heads={["Origin / Trip","Carrier","Destination","Dispatch","Expected","Actual delivery",...(page===11?["POD date","POD status","Age (days)"]:["Delivery status"]),"Action"]} rows={visibleTracks.map(r=>({key:r.t.key,cells:[r.t.origin+" / "+r.t.trip,r.t.carriers.join(", ")||"—",r.t.destinations.join(", ")||"—",date(r.t.dispatch),date(r.expected),date(r.actual),...(page===11?[date(r.pod),<Status key="pod" value={r.podStatus}/>,r.age??"—"]:[<Status key="delivery" value={r.status}/>]),writable?<button key="edit" className="link" onClick={()=>editDelivery(r.t)}>Update dates</button>:"—"]}))}/>
    </>:<><div className="ops-grid">
      <Metric label="Known freight" value={money(freightKnown.length?freightTotal:null)} detail={freightKnown.length+" CNS requirements with freight"}/>
      <Metric label="ERP matched" value={number(matched.length)} detail="Created and matched CNS"/>
      <Metric label="Bill prepared" value={number(billingRows.filter(r=>r.flag==="Bill Prepared").length)} detail="ERP billing flag"/>
      <Metric label="Recorded receipts" value={money(billingRows.some(r=>r.p?.amountPaise)?received:null)} detail="Not inferred from freight or bill flag"/>
    </div><Table key={"billing"+query+filter+origin+from+to} name="Freight and billing register" heads={["Trip / ERP code","Movement","CNS","Freight","ERP status","Billing","Payment","Receipt amount","Action"]} rows={visibleBilling.map(({j,p,flag})=>({key:paymentKey(j.trip,j.code,j.cns),cells:[j.trip+" / "+j.code,j.concern,j.cns||"—",money(j.amount),j.erp,<Status key="bill" value={flag}/>,<Status key="pay" value={p?.status||"Not recorded"}/>,money(p?.amountPaise??null),admin&&isMatched(j)?<button key="edit" className="link" onClick={()=>editPayment(j)}>Update receipt</button>:"—"]}))}/></>)}
    {editing&&<EditEntry entry={editing} today={today} close={()=>edit(undefined)} save={async record=>{await save({op:"operationsSave",operations:record});}}/>}
  </div>;
}
