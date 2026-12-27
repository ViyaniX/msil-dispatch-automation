"use client";

import {useMemo,useState} from "react";
import type {Job} from "../lib/cns-model";
import {displayDate,mismatch} from "../lib/cns-model";
import {groupBy,isCnsEligible} from "../lib/cns-engine";
import {creationActivity,dashboardCounts,dashboardMovements,isCreated,isPending,percent,type ActivityPeriod} from "../lib/cns-dashboard-metrics";
import {ArrowUpRight,ArrowRight,FileCheck2,Clock3,ClipboardCheck,ShieldCheck,TriangleAlert,ChartColumn,ClipboardX,CheckCircle2,Layers3,Activity} from "lucide-react";

const number=(n:number)=>n.toLocaleString("en-IN");
const periods:ActivityPeriod[]=["Daily","Weekly","Monthly"];
const metricTests:(readonly [string,(j:Job)=>boolean])[]=[
  ["Total CNS Requirements",()=>true],["Eligible CNS",isCnsEligible],["CNS Created",isCreated],
  ["Pending CNS",isPending],["ERP Matched",j=>j.erp==="Matched"],["ERP Mismatch",mismatch],
];
export default function Dashboard({jobs,open}:{jobs:Job[];open:(title:string,items:Job[])=>void}){
  const [showActivityTable,setActivityTable]=useState(false);
  const [period,setPeriod]=useState<ActivityPeriod>("Daily");
  const [movement,setMovement]=useState<"All"|"Primary"|"Secondary">("All");
  const c=useMemo(()=>dashboardCounts(jobs),[jobs]);
  const groups=useMemo(()=>dashboardMovements(jobs),[jobs]);
  const activity=useMemo(()=>creationActivity(jobs,period),[jobs,period]);
  const primary=jobs.filter(j=>j.origin==="BID"),secondary=jobs.filter(j=>j.origin==="TVPB");
  const complete=percent(c.created.length,jobs.length);
  const maxVolume=Math.max(1,...groups.map(g=>g.jobs.length));
  const maxActivity=Math.max(1,...activity.map(b=>b.primary.length+b.secondary.length));
  const visibleGroups=groups.filter(g=>movement==="All"||(movement==="Secondary"?g.name==="Secondary":g.name!=="Secondary"));
  const ranked=groups.filter(g=>g.ready.length).sort((a,b)=>b.ready.length-a.ready.length);
  const recentTotal=activity.reduce((n,b)=>n+b.primary.length+b.secondary.length,0);
  const cards=[
    {label:"Eligible CNS",items:c.eligible,icon:ClipboardCheck,tone:"cyan",detail:"Eligible for creation"},
    {label:"CNS Created",items:c.created,icon:FileCheck2,tone:"lime",detail:"Number and date recorded"},
    {label:"Pending CNS",items:c.pending,icon:Clock3,tone:"amber",detail:"Awaiting complete CNS"},
    {label:"ERP Matched",items:c.matched,icon:ShieldCheck,tone:"good",detail:"Reconciled with ERP"},
    {label:"ERP Mismatch",items:c.exceptions,icon:TriangleAlert,tone:"bad",detail:"Requires reconciliation"},
    {label:"Non Eligible CNS",items:c.nonEligible,icon:ClipboardX,tone:"muted",detail:"Eligibility not met"},
  ];
  function row(label:string,items:Job[]){
    const rate=items.length?Math.round(100*items.filter(isCreated).length/items.length):null;
    return <tr key={label} className={label.startsWith("Total ")?"cn-subtotal":undefined}><td>{label}</td>{metricTests.map(([title,select])=>{
      const matches=items.filter(select);
      return <td key={title}><button disabled={!matches.length} className="link" onClick={()=>open(label+" · "+title,matches)}>{matches.length}</button></td>;
    })}<td><div className="movement-rate">{rate===null?"—":<><progress aria-label={label+" CNS creation rate"} value={rate} max={100}/>{rate}%</>}</div></td></tr>;
  }
  return <div className="cns-insight">
    <section className="ci-command" aria-label="CNS performance">
      <div className="ci-hero">
        <div className="ci-hero-top"><span className="ci-hero-label"><Activity size={16}/> CNS creation performance</span><span className="ci-scope">Selected records</span></div>
        <div className="ci-hero-main">
          <div className="ci-rate"><strong>{jobs.length?complete.toFixed(1):"—"}{!!jobs.length&&<em>%</em>}</strong><span>Completion rate</span></div>
          <div className="ci-hero-totals">
            <button aria-label={"Total CNS Requirements "+number(jobs.length)} disabled={!jobs.length} onClick={()=>open("Total CNS Requirements",jobs)}><span>Total CNS Requirements</span><b>{number(jobs.length)}</b><ArrowUpRight size={16}/></button>
            <div><span>Created / pending</span><b>{number(c.created.length)} <i>/</i> {number(c.pending.length)}</b></div>
          </div>
        </div>
        <div className="ci-hero-track" role="progressbar" aria-label="CNS creation completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={complete}><span style={{width:complete+"%"}}/></div>
        <div className="ci-hero-foot"><span><i/> Created {number(c.created.length)}</span><span><i/> Pending {number(c.pending.length)}</span></div>
      </div>
      <div className="ci-focus">
        <div className="ci-heading"><div><h3>Action centre</h3><small>What needs attention</small></div><Clock3 size={20}/></div>
        <button className="ci-focus-main" disabled={!c.ready.length} onClick={()=>open("Eligible pending CNS",c.ready)}>
          <div><strong>{number(c.ready.length)}</strong><span>Ready for CNS creation</span></div><span className="ci-focus-arrow"><ArrowUpRight size={20}/></span>
        </button>
        <div className="ci-focus-sub">
          <button disabled={!c.nonEligible.length} onClick={()=>open("Non Eligible CNS",c.nonEligible)}><span><ClipboardX size={16}/> Non-eligible</span><b>{number(c.nonEligible.length)}</b></button>
          <button disabled={!c.exceptions.length} onClick={()=>open("ERP Mismatch",c.exceptions)}><span><TriangleAlert size={16}/> ERP mismatch</span><b>{number(c.exceptions.length)}</b></button>
        </div>
      </div>
    </section>
    <section className="ci-metric-grid" aria-label="CNS key indicators">
      {cards.map(({label,items,icon:Icon,tone,detail})=><button className="ci-kpi" data-tone={tone} key={label} disabled={!items.length} aria-label={label+" "+number(items.length)} onClick={()=>open(label,items)}>
        <span className="ci-kpi-head"><span className="ci-kpi-icon"><Icon size={17}/></span><ArrowUpRight size={14}/></span>
        <span className="ci-kpi-label">{label}</span><strong>{number(items.length)}</strong><small>{detail}</small>
      </button>)}
    </section>
    <div className="ci-analysis">
      <section className="ci-pane ci-movements">
        <div className="ci-heading"><div><h3><Layers3 size={18}/> Movement performance</h3><small>Created and pending requirements</small></div>
          <div className="ci-segment" aria-label="Movement filter">{(["All","Primary","Secondary"] as const).map(m=><button key={m} aria-pressed={movement===m} onClick={()=>setMovement(m)}>{m}</button>)}</div>
        </div>
        <div className="ci-chart-legend"><span><i className="ci-dot ci-created"/>Created</span><span><i className="ci-dot ci-pending"/>Pending</span><span>Completion</span></div>
        <div className="ci-movement-rows">{visibleGroups.map(g=>{
          const rate=percent(g.created.length,g.jobs.length);
          return <div className="ci-movement" key={g.name}>
            <button className="ci-movement-name" disabled={!g.jobs.length} onClick={()=>open(g.name+" · Total CNS Requirements",g.jobs)}><b>{g.name}</b><small>{g.detail}</small></button>
            <div className="ci-movement-visual"><div className="ci-movement-count"><span>{number(g.created.length)} created</span><span>{number(g.jobs.length)} total</span></div>
              <div className="ci-movement-track"><div className="ci-movement-scale" style={{width:percent(g.jobs.length,maxVolume)+"%"}}>
                <button hidden={!g.created.length} style={{flex:g.created.length}} disabled={!g.created.length} aria-label={g.name+" CNS Created "+g.created.length} onClick={()=>open(g.name+" · CNS Created",g.created)}/>
                <button hidden={!g.pending.length} style={{flex:g.pending.length}} disabled={!g.pending.length} aria-label={g.name+" Pending CNS "+g.pending.length} onClick={()=>open(g.name+" · Pending CNS",g.pending)}/>
              </div></div>
            </div>
            <div className="ci-movement-percent"><b>{g.jobs.length?rate+"%":"—"}</b><small>{number(g.pending.length)} pending</small></div>
          </div>;
        })}</div>
      </section>
      <section className="ci-pane ci-queue">
        <div className="ci-heading"><div><h3>Pending priorities</h3><small>Eligible backlog ranked by volume</small></div><TriangleAlert size={19}/></div>
        {ranked.length?<div className="ci-queue-rows">{ranked.map(g=><button key={g.name} onClick={()=>open(g.name+" · Eligible pending CNS",g.ready)}>
          <span className="ci-queue-marker"/><span><b>{g.name}</b><small>{g.detail}</small></span><strong>{number(g.ready.length)}</strong><ArrowRight size={15}/>
        </button>)}</div>:<div className="ci-empty"><CheckCircle2 size={26}/><b>No eligible backlog</b><small>{jobs.length?"No selected records are both eligible and pending.":"No selected requirements."}</small></div>}
        <div className="ci-queue-bottom"><span>Share of pending CNS ready for creation</span><strong>{c.pending.length?percent(c.ready.length,c.pending.length)+"%":"—"}</strong></div>
      </section>
    </div>
    <div className="ci-analysis ci-lower">
      <section className="ci-pane">
        <div className="ci-heading"><div><h3><ChartColumn size={18}/> CNS creation activity</h3><small>By recorded CNS date · latest {period==="Daily"?"14 days":period==="Weekly"?"12 weeks":"12 months"}</small></div>
          <div className="ci-segment" aria-label="Creation activity period">{periods.map(p=><button key={p} aria-pressed={period===p} onClick={()=>setPeriod(p)}>{p}</button>)}</div>
        </div>
        {activity.length?<><div className="ci-activity-note"><strong>{number(recentTotal)}</strong><span>created in displayed periods</span><div className="ci-chart-legend"><span><i className="ci-dot ci-primary"/>Primary</span><span><i className="ci-dot ci-secondary"/>Secondary</span></div></div>
          <button type="button" className="link activity-toggle" aria-pressed={showActivityTable} onClick={()=>setActivityTable(!showActivityTable)}>{showActivityTable?"Show chart":"View counts as a table"}</button>
          {showActivityTable?<div className="scroll activity-data"><table aria-label="CNS creation activity by period">
            <thead><tr><th>Period start</th><th>Primary</th><th>Secondary</th><th>Total</th></tr></thead>
            <tbody>{activity.map(b=><tr key={b.date}><td>{displayDate(b.date)}</td><td>{number(b.primary.length)}</td><td>{number(b.secondary.length)}</td>
              <td><button className="link" disabled={!b.primary.length&&!b.secondary.length} onClick={()=>open("CNS Created · "+displayDate(b.date)+" – "+displayDate(b.until),[...b.primary,...b.secondary])}>{number(b.primary.length+b.secondary.length)}</button></td></tr>)}</tbody>
          </table></div>:<div className="ci-activity-chart" aria-label="CNS creation activity chart">
            {activity.map((b,i)=>{
              const total=b.primary.length+b.secondary.length;
              const label=period==="Monthly"?displayDate(b.date).slice(3):displayDate(b.date).slice(0,6);
              return <div className="ci-activity-col" key={b.date}>
                <button className="ci-activity-hit" disabled={!total} aria-label={displayDate(b.date)+" to "+displayDate(b.until)+": "+total+" created"} title={displayDate(b.date)+" · "+b.primary.length+" primary, "+b.secondary.length+" secondary"} onClick={()=>open("CNS Created · "+displayDate(b.date)+" – "+displayDate(b.until),[...b.primary,...b.secondary])}>
                  <span className="ci-activity-stack" style={{height:percent(total,maxActivity)+"%"}}><i style={{flex:b.secondary.length}}/><i style={{flex:b.primary.length}}/></span>
                </button>
                <small>{i===0||i===Math.floor(activity.length/2)||i===activity.length-1?label:""}</small>
              </div>;
            })}
          </div>}</>:<div className="ci-empty"><ChartColumn size={26}/><b>No recorded creation dates</b><small>Activity will appear as CNS dates are recorded.</small></div>}
      </section>
      <section className="ci-pane ci-reconciliation">
        <div className="ci-heading"><div><h3><ShieldCheck size={18}/> ERP reconciliation</h3><small>Status across selected requirements</small></div></div>
        <div className="ci-recon-ring" style={{background:jobs.length?"conic-gradient(var(--cyan) 0 "+percent(c.matched.length,jobs.length)+"%, var(--bad) "+percent(c.matched.length,jobs.length)+"% "+percent(c.matched.length+c.exceptions.length,jobs.length)+"%, var(--line) "+percent(c.matched.length+c.exceptions.length,jobs.length)+"% 100%)":"var(--line)"}} aria-hidden="true"><div><strong>{jobs.length?percent(c.matched.length,jobs.length)+"%":"—"}</strong><small>ERP matched</small></div></div>
        <div className="ci-recon-rows">{([{label:"ERP Matched",items:c.matched,tone:"cyan"},{label:"ERP Mismatch",items:c.exceptions,tone:"bad"},{label:"Other ERP statuses",items:c.unverified,tone:"muted"}]).map(r=><button key={r.label} data-tone={r.tone} disabled={!r.items.length} onClick={()=>open(r.label,r.items)}><i/><span>{r.label}</span><b>{number(r.items.length)}</b></button>)}</div>
      </section>
    </div>
    <section className="panel flush cn-summary ci-detail">
      <div className="between cn-tools"><h3><ChartColumn size={19}/>Productivity by movement</h3><small>Select a count to view records</small></div>
      <div className="scroll cn-table"><table aria-label="CNS productivity summary">
      <thead><tr>{["Category","Required","Eligible","Created","Pending","ERP Matched","Mismatch","Creation rate"].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{["1068","1070","1069"].map(code=>row("Primary · "+code,primary.filter(j=>j.code===code)))}
        {!!primary.filter(j=>!["1068","1070","1069"].includes(j.code)).length&&row("Primary · Review",primary.filter(j=>!["1068","1070","1069"].includes(j.code)))}
        {row("Total Primary",primary)}
        {[...groupBy(secondary,j=>(j.primary||"Primary TPT pending")+" · "+(j.code||"Mapping pending"))].map(([name,items])=>row("Secondary · "+name,items))}
        {row("Total Secondary",secondary)}
      </tbody><tfoot>{row("All movements",jobs)}</tfoot></table></div>
    </section>
  </div>;
}
