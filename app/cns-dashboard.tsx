"use client";

import {useEffect,useMemo,useState} from "react";
import {
  ArrowRight, ArrowUpRight, ChartColumn, CheckCircle2, ClipboardCheck, ClipboardX,
  Clock3, FileCheck2, Layers3, ListOrdered, ShieldCheck, Table2, TriangleAlert,
} from "lucide-react";
import "./productivity.css";
import {ChartCanvas,type ChartFactory} from "./chart-canvas";
import {countSeries,movementSeries} from "../lib/chart-model";
import {useMotionRef} from "./ui-motion";
import {api,hosted} from "./ui";
import {displayDate,type Job} from "../lib/cns-model";
import {groupBy} from "../lib/cns-engine";
import {cnsAging} from "../lib/cns-workflow-insights";
import {
  activityClock,activityWindow,creationActivity,dashboardCounts,dashboardErpVerdicts,dashboardMovements,percent,type ActivityPeriod,type ActivityRecord,
} from "../lib/cns-dashboard-metrics";

type OpenRecords=(title:string,items:Job[])=>void;
type Counts=ReturnType<typeof dashboardCounts>;
type Movements=ReturnType<typeof dashboardMovements>;
const number=(n:number)=>n.toLocaleString("en-IN");
const rate=(n:number,total:number)=>total ? percent(n,total)+"%" : "—";
const periods:ActivityPeriod[]=["Last 24h","Daily","Weekly","Monthly"];
const movements=["All","Primary","Secondary"] as const;
const indicators=[
  {label:"CNS Created",key:"created",icon:FileCheck2,related:"Eligible CNS",other:"eligible",secondary:ClipboardCheck},
  {label:"Pending CNS",key:"pending",icon:Clock3,related:"Non Eligible CNS",other:"nonEligible",secondary:ClipboardX},
  {label:"ERP Mismatch",key:"exceptions",icon:TriangleAlert,related:"ERP Matched",other:"matched",secondary:ShieldCheck},
] as const;
const columns=[
  ["Required","Total CNS Requirements","jobs"], ["Eligible","Eligible CNS","eligible"],
  ["Created","CNS Created","created"], ["Pending","Pending CNS","pending"],
  ["ERP Matched","ERP Matched","matched"], ["Mismatch","ERP Mismatch","exceptions"],
] as const;

function Performance({counts,open}:{counts:Counts;open:OpenRecords}){
  const {jobs,created}=counts;
  const completion=percent(created.length,jobs.length);
  const totalRef=useMotionRef<HTMLElement>(jobs.length,"metric");
  const ring=useMemo<ChartFactory<"doughnut">>(()=>()=>({type:"doughnut",data:{labels:["Created","Remaining"],datasets:[{data:jobs.length?[created.length,jobs.length-created.length]:[0,1],backgroundColor:["#52e2c4","#ffffff30"],borderWidth:0}]},options:{responsive:true,maintainAspectRatio:false,animation:false,cutout:"83%",events:[],plugins:{tooltip:{enabled:false}}}}),[jobs.length,created.length]);
  return <section className="productivity-stats" aria-label="CNS performance">
    <div className="ci-hero">
      <button className="ci-total" aria-label={"Total CNS Requirements "+number(jobs.length)}
        disabled={!jobs.length} onClick={()=>open("Total CNS Requirements",jobs)}>
        <span>Total CNS Requirements</span>
        <strong ref={totalRef}>{number(jobs.length)}</strong>
        {!!jobs.length&&<span>View records <ArrowRight size={15}/></span>}
      </button>
      <div className="cn-progress" role={jobs.length?"progressbar":undefined}
        aria-label={jobs.length?"CNS creation completion":undefined} aria-valuenow={jobs.length?completion:undefined}>
        <ChartCanvas factory={ring} className="chartjs-ring" height={116} label="CNS completion ring" fallback={<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="45" stroke="#ffffff30"/>{!!completion&&<circle cx="50" cy="50" r="45" pathLength={100} stroke="currentColor" strokeDasharray={completion+" 100"} transform="rotate(-90 50 50)"/>}</svg>}/>
        <b>{rate(created.length,jobs.length)}</b><span>Completion</span>
      </div>
    </div>
    {indicators.map(({key,label,icon:Icon,related,other,secondary:Secondary})=>{
      const items=counts[key],detail=counts[other];
      return <div className="productivity-stat" data-key={key} key={key}>
        <button disabled={!items.length} aria-label={label+" "+number(items.length)} onClick={()=>open(label,items)}>
          <span><Icon size={17}/>{label}</span>
          <strong>{number(items.length)}</strong>
          {!!items.length&&<ArrowUpRight size={16}/>}
        </button>
        <button disabled={!detail.length} aria-label={related+" "+number(detail.length)} onClick={()=>open(related,detail)}>
          <Secondary size={15}/>{related}<b>{number(detail.length)}</b>
        </button>
      </div>;
    })}
  </section>;
}

function MovementPerformance({groups,open}:{groups:Movements;open:OpenRecords}){
  const [movement,setMovement]=useState<typeof movements[number]>("All");
  const visible=groups.filter(g=>movement==="All"||(movement==="Secondary"?g.name==="Secondary":g.name!=="Secondary"));
  const values=movementSeries(visible);
  const factory:ChartFactory<"bar">=theme=>({type:"bar",data:{labels:visible.map(g=>g.name),datasets:[
    {label:"Created",data:values.created,backgroundColor:theme.primary,borderRadius:5,maxBarThickness:24},
    {label:"Pending",data:values.pending,backgroundColor:theme.pending,borderRadius:5,maxBarThickness:24}]},
    options:{indexAxis:"y",responsive:true,maintainAspectRatio:false,animation:false,scales:{x:{stacked:true,beginAtZero:true,grid:{color:theme.grid},ticks:{color:theme.muted,precision:0,maxTicksLimit:5}},y:{stacked:true,grid:{display:false},ticks:{color:theme.muted}}},onClick:(_e,items)=>{const hit=items[0];if(hit){const g=visible[hit.index],created=hit.datasetIndex===0,rows=created?g.created:g.pending;if(rows.length)open(g.name+" · "+(created?"CNS Created":"Pending CNS"),rows);}}}});
  return <section className="ci-pane ci-movements">
    <div className="ci-heading">
      <h2><Layers3 size={18}/> Movement performance</h2>
      <div className="ci-segment" role="group" aria-label="Movement filter">
        {movements.map(m=><button key={m} aria-pressed={movement===m} onClick={()=>setMovement(m)}>{m}</button>)}
      </div>
    </div>
    <div className="ci-chart-legend">
      <span><i className="ci-dot ci-created"/>Created</span>
      <span><i className="ci-dot ci-pending"/>Pending</span>
      <span>Labels: total requirements</span>
    </div>
    <ChartCanvas factory={factory} label="CNS created and pending by movement" className="chartjs-movement" height={Math.max(130,visible.length*38+40)} motionKey={movement} labels="stack-total"/>
    <div className="ci-movement-rows">{visible.map(g=>
      <div className="ci-movement" key={g.name}>
        <button className="ci-movement-name" disabled={!g.jobs.length}
          aria-label={g.name+" · Total CNS Requirements "+number(g.jobs.length)}
          onClick={()=>open(g.name+" · Total CNS Requirements",g.jobs)}>
          <b>{g.name}</b><small>{g.detail}</small>
        </button>
        <div className="ci-movement-visual">
          <div className="ci-movement-count">
            <span>{number(g.jobs.length)} total</span>
          </div>
          <div className="chartjs-value-actions">{([["CNS Created",g.created],["Pending CNS",g.pending]] as const).map(([label,items])=><button key={label} disabled={!items.length} data-kind={label==="CNS Created"?"created":"pending"} aria-label={g.name+" "+label+" "+items.length} onClick={()=>open(g.name+" · "+label,items)}>{number(items.length)} {label==="CNS Created"?"created":"pending"}</button>)}</div>
        </div>
        <div className="ci-movement-percent">
          <b>{rate(g.created.length,g.jobs.length)}</b><small>{number(g.pending.length)} pending</small>
        </div>
      </div>
    )}</div>
  </section>;
}

function Priorities({counts,groups,open}:{counts:Counts;groups:Movements;open:OpenRecords}){
  const [selected,setSelected]=useState<"ready"|"exceptions"|"blocked">();
  const eligible=new Set(counts.eligible);
  const queues=[
    {key:"ready",title:"Ready",label:"Eligible pending CNS",detail:"Ready for CNS creation",items:counts.ready},
    {key:"blocked",title:"On hold",label:"Pending eligibility",detail:"Pending eligibility",items:counts.pending.filter(j=>!eligible.has(j))},
    {key:"exceptions",title:"ERP",label:"ERP Mismatch",detail:"Review ERP discrepancies",items:counts.exceptions},
  ] as const;
  const queue=queues.find(q=>q.key===selected)??queues.find(q=>q.items.length)??queues[0];
  const included=new Set(queue.items);
  const ranked=groups.map(g=>({...g,items:g.jobs.filter(j=>included.has(j))}))
    .filter(g=>g.items.length).sort((a,b)=>b.items.length-a.items.length);
  return <section className="ci-pane ci-queue" aria-label="Action centre">
    <h2><ListOrdered size={18}/> Work queue</h2>
    <div className="ci-segment queue-tabs" role="group" aria-label="Work queue">
      {queues.map(q=><button key={q.key} aria-pressed={q===queue} onClick={()=>setSelected(q.key)}>
        {q.title} <b>{number(q.items.length)}</b>
      </button>)}
    </div>
    {ranked.length?<><button className="ci-ready" data-queue={queue.key} onClick={()=>open(queue.label,queue.items)}>
      <span>{queue.detail}</span><ArrowRight size={16}/>
    </button>
    <div className="ci-queue-rows">
      {ranked.map((g,index)=><button key={g.name} onClick={()=>open(g.name+" · "+queue.label,g.items)}>
        <span aria-hidden="true">{index+1}</span><span><b>{g.name}</b><small>{g.detail}</small></span>
        <strong>{number(g.items.length)}</strong><ArrowUpRight size={15}/>
      </button>)}
    </div></>:<div className="ci-empty">
      {counts.jobs.length?<CheckCircle2 size={26}/>:<Clock3 size={26}/>}
      <b>{counts.jobs.length?"No work in this queue":"No requirements selected"}</b>
      <small>{counts.jobs.length?queue.detail+" · 0 records":"Check your dates and filters."}</small>
    </div>}
    <div className="ci-queue-bottom"><span>Ready for creation · share of pending</span>
      <strong>{rate(counts.ready.length,counts.pending.length)}</strong></div>
  </section>;
}

type OpenActivity=(title:string,items:ActivityRecord[])=>void;
export type ActivitySnapshot={key:string;rows:ActivityRecord[];checked:number};
function Activity({jobs,open,now,revision,seed,onRecorded}:{jobs:Job[];open:OpenActivity;now:number;revision:number;seed?:ActivitySnapshot;onRecorded:(value:ActivitySnapshot)=>void}){
  const [table,setTable]=useState(false);
  const [period,setPeriod]=useState<ActivityPeriod>("Last 24h");
  const [remote,setRemote]=useState<ActivitySnapshot>();
  const [failure,setFailure]=useState<{key:string;message:string}>();
  const [retry,setRetry]=useState(0);
  const {from,to}=activityWindow(period,now);
  const recorded=period==="Last 24h";
  const key=(recorded?"recorded":"document")+"|"+from+"|"+to;
  const error=failure?.key===key?failure.message:"";
  useEffect(()=>{
    if(!hosted&&!recorded)return;
    let live=true,busy=false;
    async function refresh(){
      if(busy||document.hidden)return;
      busy=true;
      try{
        const rows=await api<ActivityRecord[]>("workspace",{action:"cns",op:recorded?"recordedActivity":"creationActivity",from,to});
        if(!Array.isArray(rows))throw new Error("Invalid activity response.");
        if(live){const snapshot={key,rows,checked:Date.now()};setRemote(snapshot);if(recorded)onRecorded(snapshot);setFailure(undefined); }
      }catch{if(live)setFailure({key,message:"Activity could not be refreshed."});}
      finally{busy=false;}
    }
    if(seed?.key!==key||Date.now()-seed.checked>15000||retry>0)void refresh();
    const timer=setInterval(refresh,60000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{live=false;clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[from,to,key,retry,revision,recorded,seed,onRecorded]);
  const current=remote?.key===key&&(!seed||seed.key!==key||remote.checked>=seed.checked)?remote:seed?.key===key?seed:undefined;
  const rows=hosted||recorded?current?.rows:jobs;
  const buckets=useMemo(()=>rows?creationActivity(rows,period,now):[],[rows,period,now]);
  const totals=buckets.map(b=>b.primary.length+b.secondary.length);
  const primary=buckets.reduce((sum,b)=>sum+b.primary.length,0);
  const secondary=buckets.reduce((sum,b)=>sum+b.secondary.length,0);

  const labelRange=(b:typeof buckets[number])=>b.start!==undefined&&b.end!==undefined
    ?displayDate(b.date)+" "+activityClock(b.start)+" – "+displayDate(b.until)+" "+activityClock(b.end)
    :b.date===b.until?displayDate(b.date):displayDate(b.date)+" – "+displayDate(b.until);
  const openBucket=(b:typeof buckets[number])=>open("CNS Created · "+labelRange(b),[...b.primary,...b.secondary]);
  const bucketName=(b:typeof buckets[number])=>b.start!==undefined?activityClock(b.start):period==="Monthly"?displayDate(b.date).slice(3,6):displayDate(b.date).slice(0,6);
  const values=countSeries(buckets);
  const factory:ChartFactory<"bar">=theme=>({type:"bar",data:{labels:buckets.map(bucketName),datasets:[
    {label:"Primary",data:values.primary,backgroundColor:theme.primary,borderRadius:5,maxBarThickness:32},
    {label:"Secondary",data:values.secondary,backgroundColor:theme.secondary,borderRadius:5,maxBarThickness:32}]},
    options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},scales:{x:{stacked:true,grid:{display:false},ticks:{color:theme.muted,autoSkip:true,maxRotation:0}},y:{stacked:true,beginAtZero:true,grid:{color:theme.grid},ticks:{color:theme.muted,precision:0,maxTicksLimit:5}}},plugins:{tooltip:{callbacks:{title:items=>items.length?labelRange(buckets[items[0].dataIndex]):"",footer:items=>items.length?"Total: "+number(totals[items[0].dataIndex]):""}}},onClick:(_e,items)=>{const i=items[0]?.index;if(i!==undefined&&totals[i])openBucket(buckets[i]);}}});
  const summary=period==="Last 24h"?"Recorded in system · Last 24h · IST":displayDate(from)+" – "+displayDate(to)+" · IST";
  return <section className="ci-pane ci-activity ci-activity-live">
    <div className="ci-heading">
      <h2><ChartColumn size={18}/> CNS creation activity</h2>
      <div className="ci-segment" role="group" aria-label="Creation activity period">
        {periods.map(p=><button key={p} aria-pressed={period===p} onClick={()=>setPeriod(p)}>{p}</button>)}
      </div>
    </div>
    <div className="activity-window"><span>{summary}</span><span>All dispatch dates</span></div>
    {error&&<div className="activity-warning" role="status">{error} {rows&&"Showing last successful data. "}<button className="link" onClick={()=>{setFailure(undefined);setRetry(v=>v+1);}}>Retry</button></div>}
    {!rows?<div className="ci-empty" role="status"><Clock3 size={24}/><b>{error?"Creation activity unavailable":"Loading creation activity…"}</b></div>:<>
    <div className="activity-metrics">
      <div><small>{recorded?"New CNS recorded":"Total created"}</small><strong>{number(primary+secondary)}</strong></div>
      <div><small><i className="ci-dot ci-primary"/>Primary</small><strong>{number(primary)}</strong></div>
      <div><small><i className="ci-dot ci-secondary"/>Secondary</small><strong>{number(secondary)}</strong></div>
    </div>
    <div className="activity-window activity-detail">
      <span>{(hosted||recorded)&&current?"Updated "+activityClock(current.checked)+" IST":"Based on CNS document dates"}</span>
      <button type="button" className="link activity-toggle" aria-pressed={table} onClick={()=>setTable(!table)}>
        {table?<><ChartColumn size={15}/>Show chart</>:<><Table2 size={15}/>View table</>}
      </button>
    </div>

    {table?<div className="scroll activity-data" tabIndex={0} role="region" aria-label="Activity counts">
      <table aria-label="CNS creation activity by period">
        <thead><tr><th>Period (IST)</th><th>Primary</th><th>Secondary</th><th>Total</th></tr></thead>
        <tbody>{buckets.map((b,i)=><tr key={b.id}>
          <td>{labelRange(b)}</td><td>{number(b.primary.length)}</td><td>{number(b.secondary.length)}</td>
          <td><button className="link" disabled={!totals[i]} aria-label={labelRange(b)+" · "+number(totals[i])+" created"}
            onClick={()=>openBucket(b)}>{number(totals[i])}</button></td>
        </tr>)}</tbody>
      </table>
    </div>:<>
      <div role="group" aria-label="CNS creation activity chart" data-period={period}>
        <ChartCanvas factory={factory} label="CNS creation activity stacked chart" className="chartjs-activity" height={250} motionKey={period} labels="stack-total"/>
        <div className="chartjs-activity-chips" aria-label="Select creation period">{buckets.map((b,i)=><button key={b.id} disabled={!totals[i]} aria-label={labelRange(b)+", "+totals[i]+" created, "+b.primary.length+" primary, "+b.secondary.length+" secondary"} onClick={()=>openBucket(b)}>{bucketName(b)} · {number(totals[i])}</button>)}</div>
      </div>
      {!primary&&!secondary&&<div className="activity-zero" role="status">{recorded?"No new CNS saved through ERP Query import or manual update in the last 24 hours.":"No CNS with recorded creation dates in this period."}</div>}
    </>}
    </>}
  </section>;
}

function Reconciliation({counts,open}:{counts:Counts;open:OpenRecords}){
  const total=counts.jobs.length;
  const statuses=dashboardErpVerdicts(counts);
  const factory:ChartFactory<"doughnut">=theme=>({type:"doughnut",data:{labels:statuses.map(s=>s.label),datasets:[{data:statuses.map(s=>s.items.length),backgroundColor:statuses.map(s=>s.tone==="matched"?theme.secondary:s.tone==="exceptions"?theme.alert:theme.muted),borderWidth:2,borderColor:theme.panel,hoverOffset:4}]},options:{responsive:true,maintainAspectRatio:false,animation:false,cutout:"72%",plugins:{tooltip:{callbacks:{label:context=>{const value=Number(context.raw);return context.label+": "+number(value)+" ("+rate(value,total)+")";}}}},onClick:(_e,items)=>{const i=items[0]?.index;if(i!==undefined&&statuses[i].items.length)open(statuses[i].label,statuses[i].items);}}});
  return <section className="ci-pane ci-reconciliation">
    <h2><ShieldCheck size={18}/> ERP reconciliation</h2>
    <div className="ci-recon-rate"><strong>{rate(counts.matched.length,total)}</strong> matched</div>
    {total>0&&<ChartCanvas factory={factory} label="ERP reconciliation status distribution" className="chartjs-erp" height={156} labels="center"/>}
    <div className="ci-recon-rows">{statuses.map(s=>
      <button key={s.label} data-key={s.tone} disabled={!s.items.length} onClick={()=>open(s.label,s.items)}>
        <i className="ci-dot"/><span>{s.label}</span><small>{rate(s.items.length,total)}</small><b>{number(s.items.length)}</b>
      </button>
    )}</div>
  </section>;
}

function Summary({counts,groups,open}:{counts:Counts;groups:Movements;open:OpenRecords}){
  const primary=counts.jobs.filter(j=>j.origin==="BID");
  const secondary=counts.jobs.filter(j=>j.origin==="TVPB");
  const carriers=groupBy(secondary,j=>(j.primary||"Primary TPT pending")+" · "+(j.code||"Mapping pending"));
  function row(label:string,group:Counts){
    const total=group.jobs.length;
    const value=total?percent(group.created.length,total):null;
    return <tr key={label} className={label.startsWith("Total ")?"cn-subtotal":undefined}>
      <td>{label}</td>
      {columns.map(([,title,key])=><td key={key}>
        <button disabled={!group[key].length} className="link" aria-label={label+" · "+title+" "+number(group[key].length)}
          onClick={()=>open(label+" · "+title,group[key])}>{number(group[key].length)}</button>
      </td>)}
      <td><div className="movement-rate">{value===null?"—":<>
        <progress aria-label={label+" CNS creation rate"} value={value} max={100}/>{value}%
      </>}</div></td>
    </tr>;
  }
  return <section className="panel flush cn-summary ci-detail">
    <div className="between cn-tools"><h2><ChartColumn size={18}/>Productivity by movement</h2><small>Select a count to view records</small></div>
    <div className="scroll cn-table" role="region" aria-label="Movement counts" tabIndex={0}>
      <table aria-label="CNS productivity summary">
        <thead><tr><th>Category</th>{columns.map(([heading])=><th key={heading}>{heading}</th>)}<th>Creation rate</th></tr></thead>
        <tbody>
          {groups.filter(g=>g.name!=="Secondary").map(g=>row(g.name==="Primary review"?"Primary · Review":"Primary · "+g.name,g))}
          {row("Total Primary",dashboardCounts(primary))}
          {[...carriers].map(([name,items])=>row("Secondary · "+name,dashboardCounts(items)))}
          {row("Total Secondary",dashboardCounts(secondary))}
        </tbody>
        <tfoot>{row("All movements",counts)}</tfoot>
      </table>
    </div>
  </section>;
}

function ControlTower({counts,open,now,activitySnapshot}:{counts:Counts;open:OpenRecords;now:number;activitySnapshot?:ActivitySnapshot}){
  const aging=useMemo(()=>cnsAging(counts.jobs,now,activitySnapshot?.rows),[counts.jobs,now,activitySnapshot]);
  const measured=aging.onTime.length+aging.late.length;
  const waiting=counts.unverified.filter(j=>!!j.cns&&!!j.created);
  const flow=[
    {label:"Ready to create",title:"Eligible pending CNS",items:counts.ready},
    {label:"On hold",title:"Non Eligible CNS",items:aging.held},
    {label:"Created · ERP pending / other",title:"CNS Created",items:waiting},
    {label:"ERP mismatch",title:"ERP Mismatch",items:counts.exceptions},
    {label:"ERP matched",title:"ERP Matched",items:counts.matched}
  ];
  return <section className="ci-pane cn-control-tower">
    <h2><Layers3 size={18}/> CNS control tower</h2>
    <div className="cn-tower-flow">{flow.map(item=><button key={item.label} disabled={!item.items.length} onClick={()=>open(item.title,item.items)}><small>{item.label}</small><strong>{number(item.items.length)}</strong></button>)}</div>
    <div className="cn-sla-title"><h3>24-hour creation SLA</h3><small>Selected requirements · eligibility timestamp · IST</small></div>
    <div className="cn-tower-flow cn-sla-totals">
      <button disabled={!aging.within.length} onClick={()=>open("CNS aging · Pending CNS",aging.within)}><small>Within SLA · pending</small><strong>{number(aging.within.length)}</strong></button>
      <button data-overdue="true" disabled={!aging.overdue.length} onClick={()=>open("CNS aging · Pending CNS",aging.overdue)}><small>Overdue · pending</small><strong>{number(aging.overdue.length)}</strong></button>
      <div><small>Recorded within SLA</small><strong>{measured?rate(aging.onTime.length,measured):"—"}</strong><small>{measured?number(measured)+" measured last-24h records":"No measured records"}</small></div>
    </div>
    <div className="cn-aging-grid">{aging.buckets.map(b=><button key={b.label} disabled={!b.items.length} onClick={()=>open("CNS aging · "+b.label+" · Pending CNS",b.items)}><small>{b.label}</small><strong>{number(b.items.length)}</strong></button>)}</div>
    <small>Recorded SLA uses available system audit times, not document dates. Missing eligibility times are not treated as overdue. ERP matched does not mean email delivered.</small>
  </section>;
}
export default function Dashboard({jobs,activityJobs=jobs,open,openActivity,now,revision=0,activitySnapshot}:{jobs:Job[];activityJobs?:Job[];open:OpenRecords;openActivity:OpenActivity;now:number;revision?:number;activitySnapshot?:ActivitySnapshot}){
  const [latestRecorded,setLatestRecorded]=useState<ActivitySnapshot>();
  const slaSnapshot=latestRecorded&&latestRecorded.checked>(activitySnapshot?.checked??0)?latestRecorded:activitySnapshot;
  const counts=useMemo(()=>dashboardCounts(jobs),[jobs]);
  const groups=useMemo(()=>dashboardMovements(jobs),[jobs]);
  return <div className="cns-insight">
    <Performance counts={counts} open={open}/>
    <div className="ci-analysis">
      <Activity jobs={activityJobs} open={openActivity} now={now} revision={revision} seed={activitySnapshot} onRecorded={setLatestRecorded}/>
      <Priorities counts={counts} groups={groups} open={open}/>
    </div>
    <div className="ci-analysis">
      <MovementPerformance groups={groups} open={open}/>
      <Reconciliation counts={counts} open={open}/>
    </div>
    <ControlTower counts={counts} open={open} now={now} activitySnapshot={slaSnapshot}/>
    <Summary counts={counts} groups={groups} open={open}/>
  </div>;
}


