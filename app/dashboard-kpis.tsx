import {fiscalAchievement} from "../lib/fiscal-achievement";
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
  show:(page:number,status?:string)=>void;showCns:(tab:0|4)=>void;
};
const count=(n:number)=>n.toLocaleString("en-IN");
const percent=(n:number|null)=>n===null?"—":n.toFixed(2)+"%";
function Kpi({title,value,detail,open,risk,reason}:{reason?:string;title:string;value:string;detail:string;open?:()=>void;risk?:boolean}){
  const style="dashboard-stat"+(value==="—"?" unknown":risk?" risk":"");
  const body=<><span>{title}</span><strong>{value}</strong><small>{detail}</small>
    {reason&&<><button type="button" className="fy-info" aria-label="Why is FY achievement unavailable?" popoverTarget="fy-reason" title={reason}><Info size={15}/></button>
      <div id="fy-reason" popover="auto">{reason}</div></>}</>;
  return open?<button className={style} onClick={open}>{body}</button>:<div className={style}>{body}</div>;
}

export function DashboardKpis({work,today,to,origin,plan,cns,trips,comparable,onTime,fleet,agedBid,agedTvpb,show,showCns}:Props){
  const month=to.slice(0,7);
  const monthEnd=new Date(Date.UTC(+to.slice(0,4),+to.slice(5,7),0)).toISOString().slice(0,10);
  const entries=Object.values(work??{}).filter((v):v is Snapshot=>v.kind==="sob"&&(!origin||v.cluster===origin));
  const sob=official(entries,month+"-01",monthEnd,to);
  const fy=fiscalAchievement(entries,to,today);
  const late=comparable-onTime;
  return <>
    <div className="dashboard-summary">
      <div><strong>Transystem Logistics</strong><span>Operating clusters · {origin||"BID & TVPB"}</span></div>
      <button onClick={()=>show(12)}><strong>Dispatch activity</strong><span>{count(trips)} trips in selected period</span></button>
      <button onClick={()=>show(9,"Dedicated")}><strong>Fleet details</strong><span>{count(fleet)} active dedicated vehicles</span></button>
    </div>
    <section className="panel overview-panel dashboard-panel">
      <div className="overview-heading"><h3><Gauge size={19} aria-hidden/>Key KPIs</h3><small>Dispatch dates · IST</small></div>
      <div className="dashboard-grid">
        <Kpi title="MTD target vs achievement" value={percent(sob?.attainment??null)}
          detail={"Official SOB · "+month+(!sob?" · No approved snapshot":!sob.target?" · Zero target":" · "+sob.groups+" groups")}
          risk={sob?.attainment!=null&&sob.attainment<100}/>
        <Kpi title="Target vs Achievement" value={percent(fy.attainment)}
          detail="Achievement % for Selected FY (till last month)" reason={fy.reason}
          risk={fy.attainment!==null&&fy.attainment<100}/>
        <Kpi title="Confirmed dispatch" value={count(plan.actual)} detail="CBUs in selected period" open={()=>show(10)}/>
        <Kpi title="Pending PODs > 30 days" value={count(agedBid+agedTvpb)} risk={agedBid+agedTvpb>0}
          detail={(!origin?"BID "+count(agedBid)+" · TVPB "+count(agedTvpb):origin)+" · All periods"} open={()=>show(11,"Over 30 days")}/>
        <Kpi title="On-time delivery" value={percent(comparable?onTime*100/comparable:null)}
          detail={comparable?count(onTime)+" of "+count(comparable)+" comparable trips":"No comparable trips"} open={()=>show(12)}/>
        <Kpi title="Late deliveries" value={comparable?count(late):"—"} detail={comparable?"Trips delivered after due date":"No comparable trips"}
          risk={late>0} open={()=>show(12,"Late delivered")}/>
        <Kpi title="CNS created" value={count(cns.created)} detail={count(cns.required)+" required"} open={()=>showCns(0)}/>
        <Kpi title="Pending CNS" value={count(cns.pending)} detail="Awaiting creation" risk={cns.pending>0} open={()=>showCns(0)}/>
        <Kpi title="ERP matched CNS" value={count(cns.matched)} detail={count(cns.exception)+" ERP exceptions"} open={()=>showCns(4)}/>
      </div>
    </section>
  </>;
}
