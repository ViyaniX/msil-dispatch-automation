import type {Job} from "../lib/cns-model";
import {groupBy,isCnsEligible} from "../lib/cns-engine";
import {mismatch} from "../lib/cns-reports";
import {ArrowUpRight,FileCheck2,Clock3,ClipboardCheck,ShieldCheck,TriangleAlert,ChartColumn,ClipboardX} from "lucide-react";

const icons=[ClipboardCheck,ClipboardX,FileCheck2,Clock3,ShieldCheck,TriangleAlert];

export default function Dashboard({jobs,open}:{jobs:Job[];open:(title:string,items:Job[])=>void}){
  const metrics:(readonly [string,(j:Job)=>boolean])[]=[
    ["Total CNS Requirements",()=>true],["Eligible CNS",isCnsEligible],["CNS Created",j=>!!j.cns&&!!j.created],
    ["Pending CNS",j=>!j.cns||!j.created],["ERP Matched",j=>j.erp==="Matched"],
    ["ERP Mismatch",mismatch],
  ];
  const primary=jobs.filter(j=>j.origin==="BID"),secondary=jobs.filter(j=>j.origin==="TVPB");
  const created=jobs.filter(metrics[2][1]).length;
  const progress=jobs.length?100*created/jobs.length:0;
  function row(label:string,items:Job[]){
    const rate=items.length?Math.round(100*items.filter(metrics[2][1]).length/items.length):null;
    return <tr key={label} className={label.startsWith("Total ")?"cn-subtotal":undefined}><td>{label}</td>{[0,1,2,3,4,5].map(i=>{
      const [title,select]=metrics[i],matches=items.filter(select);
      return <td key={title}><button disabled={!matches.length} className="link" onClick={()=>open(label+" · "+title,matches)}>{matches.length}</button></td>;
    })}<td><div className="movement-rate">{rate===null?"—":<><progress aria-label={label+" CNS creation rate"} value={rate} max={100}/>{rate}%</>}</div></td></tr>;
  }
  const unknown=primary.filter(j=>!j.code);
  return <>
    <section className="cn-scoreboard" aria-label="CNS performance">
      <div className="cn-completion">
        <button disabled={!jobs.length} onClick={()=>open(metrics[0][0],jobs)}>
          {metrics[0][0]}<strong>{jobs.length.toLocaleString("en-IN")}</strong><ArrowUpRight size={18}/>
        </button>
        <div className="cn-progress">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" fill="none" stroke="#ffffff26" strokeWidth="9"/>
            {!!progress&&<circle cx="60" cy="60" r="52" fill="none" pathLength="100" stroke="currentColor"
              strokeWidth="9" strokeLinecap="round" strokeDasharray={progress+" 100"} transform="rotate(-90 60 60)"/>}
          </svg>
          <b>{jobs.length?progress.toLocaleString("en-IN",{maximumFractionDigits:1})+"%":"—"}</b><span>Created</span>
        </div>
      </div>
      <div className="cn-metrics">{[metrics[1], ["Non Eligible CNS", (j:Job)=>!isCnsEligible(j)] as const, ...metrics.slice(2)].map(([title,test],i)=>{
      const items=jobs.filter(test);
      const Icon=icons[i];
      return <button key={title} disabled={!items.length} className="cn-score" onClick={()=>open(title,items)}>
        <Icon size={20}/><span>{title}</span><strong>{items.length.toLocaleString("en-IN")}</strong>
      </button>;
    })}</div></section>
    <section className="panel flush cn-summary">
      <div className="between cn-tools"><h3><ChartColumn size={19}/>Productivity by movement</h3><small>Select a count to view records</small></div>
      <div className="scroll cn-table"><table aria-label="CNS productivity summary">
      <thead><tr>{["Category","Required","Eligible","Created","Pending","ERP Matched","Mismatch","Creation rate"].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{["1068","1070","1069"].map(code=>row("Primary · "+code,primary.filter(j=>j.code===code)))}
        {!!unknown.length&&row("Primary · Review",unknown)}
        {row("Total Primary",primary)}
        {[...groupBy(secondary,j=>(j.primary||"Primary TPT pending")+" · "+(j.code||"Mapping pending"))].map(([name,items])=>row("Secondary · "+name,items))}
        {row("Total Secondary",secondary)}
      </tbody><tfoot>{row("All movements",jobs)}</tfoot></table></div>
    </section>
  </>;
}
