import type {Snapshot} from "./monthly.ts";
import {latestSob,monthPeriod} from "./sob.ts";

export type ForecastAssumptions={annualPlan:number;growthPercent:number;quarterPercent:[number,number,number,number]};
export const defaultForecast:ForecastAssumptions={annualPlan:9000,growthPercent:0,quarterPercent:[100,100,100,100]};
const round=(n:number)=>Math.round(n*100)/100;
const average=(values:number[])=>values.reduce((sum,n)=>sum+n,0)/values.length;
const calendarQuarter=(m:string)=>Math.floor((Number(m.slice(5,7))-1)/3);
export function forecast2027(snapshots:Snapshot[],today:string,assumptions:ForecastAssumptions){
  const {annualPlan,growthPercent,quarterPercent}=assumptions;
  if(!Number.isSafeInteger(annualPlan)||annualPlan<0||annualPlan>10000000||!Number.isFinite(growthPercent)||growthPercent< -100||growthPercent>500||quarterPercent.length!==4||quarterPercent.some(n=>!Number.isFinite(n)||n<0||n>500))throw new Error("Invalid forecast assumptions.");
  // Use closed months with complete end-of-month reports from both movements.
  // Never sum daily cumulative snapshots or interpret a missing report as zero.
  const months=[...new Set(snapshots.map(s=>s.from.slice(0,7)))].filter(m=>m>="2026-01"&&m<"2027-01"&&m<today.slice(0,7)).sort();
  const history=months.flatMap(month=>{
    const end=monthPeriod(month+"-01")[1];
    const rows=latestSob(snapshots,month,end);
    if(!["BID","TVPB"].every(origin=>rows.some(r=>r.cluster===origin&&r.asOf===end)))return [];
    if(rows.some(r=>r.asOf!==end))return [];
    return [{month,target:rows.reduce((n,r)=>n+r.target,0),actual:rows.reduce((n,r)=>n+r.actual,0)}];
  });
  const provisional=Array.from({length:12},(_,i)=>{
    const q=Math.floor(i/3),sample=history.filter(h=>calendarQuarter(h.month)===q),basis=sample.length?sample:history;
    const multiplier=quarterPercent[q]/100;
    return {month:`2027-${String(i+1).padStart(2,"0")}`,quarter:q+1,basis:sample.length?`2026 Q${q+1} (${sample.length} months)`:history.length?`All closed 2026 months (${history.length})`:"No complete history",
      estimatedSobTarget:basis.length?round(average(basis.map(h=>h.target))*multiplier):null,
      expected:basis.length?Math.round(average(basis.map(h=>h.actual))*multiplier*(1+growthPercent/100)):null};
  });
  // Allocate the management plan exactly, using estimated achievement weights;
  // a flat plan is visibly an assumption if historical weights are unavailable.
  const sum=provisional.reduce((n,r)=>n+(r.expected??0),0);
  const shares=provisional.map(r=>annualPlan*(sum?(r.expected??0)/sum:1/12));
  const plans=shares.map(Math.floor);let remaining=annualPlan-plans.reduce((n,v)=>n+v,0);
  for(const i of shares.map((v,i)=>({i,f:v-plans[i]})).sort((a,b)=>b.f-a.f||a.i-b.i)){if(remaining<=0)break;plans[i.i]++;remaining--;}
  const rows=provisional.map((r,i)=>({...r,plan:plans[i],conservative:r.expected===null?null:Math.round(r.expected*.9),stretch:r.expected===null?null:Math.round(r.expected*1.1)}));
  return {history,rows,planBasis:sum?"Historical achievement weights":"Equal monthly planning allocation"};
}
