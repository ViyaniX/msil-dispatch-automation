import type {Job} from "./cns-model.ts";
import type {RecordRow} from "./monthly.ts";
import {dateOk,isMatched} from "./operations.ts";

const exceptionStatuses=new Set(["Mismatch Found","Ambiguous Match","Not Found in ERP"]);
export const movementLabels=["1068 · Direct dealer","1070 · Stockyard","1069 · Second leg","Secondary · TVPB","Primary · Review"] as const;
function movement(job:Job){
  return job.concern==="Secondary"?3:job.code==="1068"?0:job.code==="1070"?1:job.code==="1069"?2:4;
}
const empty=()=>({required:0,created:0,pending:0,matched:0,exception:0,verification:0});
function accumulate(target:ReturnType<typeof empty>,job:Job){
  target.required++;
  if(!job.cns||!job.created){target.pending++;return;}
  target.created++;
  if(isMatched(job))target.matched++;
  else if(exceptionStatuses.has(job.erp))target.exception++;
  else target.verification++;
}
/** CNS cohort is based on recorded dispatch date, not CNS creation date.
 * Status is current, not inferred historical status; unknown dates stay outside the period. */
export function overviewCns(jobs:readonly Job[],from:string,to:string,origin:string){
  const total=empty(),groups=movementLabels.map(label=>({label,...empty()}));
  let undated=0;
  for(const j of jobs){
    if(!j.active||origin&&j.origin!==origin)continue;
    if(!dateOk(j.dispatch)){undated++;continue;}
    if(j.dispatch<from||j.dispatch>to)continue;
    accumulate(total,j);accumulate(groups[movement(j)],j);
  }
  return {...total,groups,undated,creationRate:total.required?100*total.created/total.required:null};
}
/** Last 12 calendar months within selected date interval; count physical confirmed CBUs only. */
export function overviewTrend(rows:readonly RecordRow[],from:string,to:string,origin:string){
  if(!dateOk(from)||!dateOk(to)||from>to)return [];
  const last=new Date(to.slice(0,7)+"-01T00:00:00Z"),months=new Map<string,{month:string;BID:number;TVPB:number}>();
  for(let i=11;i>=0;i--){
    const month=new Date(Date.UTC(last.getUTCFullYear(),last.getUTCMonth()-i,1)).toISOString().slice(0,7);
    if(month>=from.slice(0,7))months.set(month,{month,BID:0,TVPB:0});
  }
  for(const r of rows){
    if(!r.confirmed||!dateOk(r.dispatch)||r.dispatch<from||r.dispatch>to||origin&&r.cluster!==origin||r.cluster!=="BID"&&r.cluster!=="TVPB")continue;
    const month=months.get(r.dispatch.slice(0,7));
    if(month)month[r.cluster]++;
  }
  return [...months.values()];
}
