import {fiscalAchievement} from "../lib/fiscal-achievement";
import {useId} from "react";
import {Gauge,Info} from "lucide-react";
import {fiscal,official,type Ledger,type Snapshot} from "../lib/monthly";
import type {targetReport} from "../lib/operations";
import type {overviewCns} from "../lib/overall-overview";
import "./dashboard-kpis.css";

type Range={from:string;to:string};
export function DashboardYear({from,to,today,change}:Range&{today:string;change:(range:Range)=>void}){
  const current=fiscal(today.slice(0,7));
  const end=(year:number)=>year===current?today:(year+1)+"-03-31";
  const selected=fiscal(from.slice(0,7));
  const full=selected&&from===selected+"-04-01"&&to===end(selected);
  return <label className="dashboard-year">Financial year
    <select aria-label="Dashboard financial year" value={full?selected:""} onChange={e=>{
      const year=Number(e.target.value);
      change({from:year+"-04-01",to:end(year)});
    }}>
      {!full&&<option disabled value="">Custom dates</option>}
      {Array.from({length:Math.max(5,full?current-selected+1:0)},(_,i)=>current-i).map(year=>
        <option key={year} value={year}>{year}–{year+1}</option>)}
    </select>
  </label>;
}

type Props={
  work?:Ledger;today:string;to:string;origin:string;plan:ReturnType<typeof targetReport>;cns:ReturnType<typeof overviewCns>;
  trips:number;comparable:number;onTime:number;fleet:number;agedBid:number;agedTvpb:number;
  show:(page:number,status?:string)=>void;showCns:(tab:0|7|9|12)=>void;
};
const count=(n:number)=>n.toLocaleString("en-IN");
const percent=(n:number|null)=>n===null?"—":n.toFixed(2)+"%";
function Kpi({title,value,detail,open,risk,reason}:{reason?:string;title:string;value:string;detail:string;open?:()=>void;risk?:boolean}){
  const id=useId();
  const style="dashboard-stat"+(value==="—"?" unknown":risk?" risk":"");
  const body=<><span>{title}</span><strong>{value}</strong><small>{detail}</small></>;
  if(open)return <button className={style} onClick={open}>{body}</button>;
  return <div className={style}>{body}
    {reason&&<><button type="button" className="kpi-info" aria-label={"Why is "+title+" unavailable?"} popoverTarget={id} title={reason}><Info size={15}/></button>
      <div className="kpi-reason" id={id} popover="auto">{reason}</div></>}
  </div>;
}

export function DashboardKpis({work,today,to,origin,plan,cns,trips,comparable,onTime,fleet,agedBid,agedTvpb,show,showCns}:Props){
  const month=to.slice(0,7);
  const monthEnd=new Date(Date.UTC(+to.slice(0,4),+to.slice(5,7),0)).toISOString().slice(0,10);
  const entries=Object.values(work??{}).filter((v):v is Snapshot=>v.kind==="sob"&&(!origin||v.cluster===origin));
  const sob=official(entries,month+"-01",monthEnd,to);
  const fy=fiscalAchievement(entries,to,today);
  const late=comparable-onTime;
  const clusters=[{origin:"BID",total:agedBid},{origin:"TVPB",total:agedTvpb}].filter(p=>!origin||p.origin===origin);
  const monthLabel=month===today.slice(0,7)?"Current Month":new Date(month+"-01T00:00:00Z").toLocaleDateString("en-IN",{month:"long",year:"numeric",timeZone:"UTC"});
  return <>
    <div className="dashboard-summary">
      <div><strong>Transystem Logistics</strong><span title={clusters.map(p=>p.origin).join(", ")}>Operating Cluster Total : {clusters.length}</span></div>
      <button onClick={()=>show(12)}><strong>Dispatch Activity</strong><span>Total Trips : {count(trips)}</span></button>
      <button onClick={()=>show(9,"Dedicated")}><strong>Fleet Details</strong><span title="Active dedicated vehicles">Total Fleet Count : {count(fleet)}</span></button>
    </div>
    <section className="panel overview-panel dashboard-panel">
      <div className="overview-heading"><h3><Gauge size={19} aria-hidden/>Key KPIs</h3><small>Dispatch dates · IST</small></div>
      <div className="dashboard-grid">
        <Kpi title="MTD Target vs Achievement" value={percent(sob?.attainment??null)}
          detail={"SOB Achievement % for "+monthLabel}
          reason={!sob?"No approved SOB snapshot for "+month:!sob.target?"Zero target for "+month:""}
          risk={sob?.attainment!=null&&sob.attainment<100}/>
        <Kpi title="Target vs Achievement" value={percent(fy.attainment)}
          detail="Achievement % for Selected FY (till last month)" reason={fy.reason}
          risk={fy.attainment!==null&&fy.attainment<100}/>
        <Kpi title="Confirmed dispatch" value={count(plan.actual)} detail="CBUs for Selected Period" open={()=>show(10)}/>
        <button className={"dashboard-stat pod-stat"+(clusters.some(p=>p.total>0)?" risk":"")} onClick={()=>show(11,"Over 30 days")} title="All dispatch periods">
          <span>Pending PODs &gt; 30 Days</span>
          <span className="pod-values">{clusters.map(p=><span key={p.origin}><strong>{count(p.total)}</strong><small>{p.origin} PODs</small></span>)}</span>
        </button>
        <Kpi title="On-Time Delivery %" value={comparable?Number((onTime*100/comparable).toFixed(2))+"%":"—"}
          detail={"No. of Delayed Trips: "+(comparable?count(late):"—")} open={()=>show(12)}/>
        <Kpi title="Transit Damage % for Selected FY" value="—"
          detail={"Damaged VINs/Total VINs ("+fiscal(month)+"-"+(fiscal(month)+1)+"): —/—"}
          reason="Verified transit damage records and VIN totals are not connected to this dashboard." />
        <Kpi title="CNS created" value={count(cns.created)} detail={count(cns.required)+" CNS Required"} open={()=>showCns(9)}/>
        <Kpi title="Pending CNS" value={count(cns.pending)} detail="Awaiting Creation" risk={cns.pending>0} open={()=>showCns(7)}/>
        <Kpi title="ERP matched CNS" value={count(cns.matched)} detail={count(cns.exception)+" ERP Exceptions"} open={()=>showCns(12)}/>
      </div>
    </section>
  </>;
}
