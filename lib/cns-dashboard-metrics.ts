import {dateValid,mismatch,type Job} from "./cns-model.ts";
import {isCnsEligible} from "./cns-engine.ts";

export const isCreated=(j:Job)=>Boolean(j.cns&&j.created);
export const isPending=(j:Job)=>!isCreated(j);
export const percent=(n:number,d:number)=>d?Math.round(n/d*1000)/10:0;
export function dashboardCounts(jobs:Job[]){
  const eligible:Job[]=[],nonEligible:Job[]=[],created:Job[]=[],pending:Job[]=[];
  const matched:Job[]=[],exceptions:Job[]=[],unverified:Job[]=[],ready:Job[]=[];
  for(const j of jobs){
    const ok=isCnsEligible(j),done=isCreated(j);
    (ok?eligible:nonEligible).push(j);
    (done?created:pending).push(j);
    if(ok&&!done)ready.push(j);
    if(j.erp==="Matched")matched.push(j);
    else if(mismatch(j))exceptions.push(j);
    else unverified.push(j);
  }
  return {jobs,eligible,nonEligible,created,pending,matched,exceptions,unverified,ready};
}

const movementDefinitions=[
  {name:"1068",detail:"BID → Dealer",filter:(j:Job)=>j.origin==="BID"&&j.code==="1068"},
  {name:"1070",detail:"BID → TVP",filter:(j:Job)=>j.origin==="BID"&&j.code==="1070"},
  {name:"1069",detail:"TVP → Dealer · second leg",filter:(j:Job)=>j.origin==="BID"&&j.code==="1069"},
  {name:"Secondary",detail:"TVPB → Dealer",filter:(j:Job)=>j.origin==="TVPB"},
  {name:"Primary review",detail:"Other / unmapped code",filter:(j:Job)=>j.origin==="BID"&&!["1068","1070","1069"].includes(j.code)}
] as const;
export function dashboardMovements(jobs:Job[]){
  return movementDefinitions.map(({name,detail,filter})=>({name,detail,...dashboardCounts(jobs.filter(filter))}))
    .filter(g=>g.name!=="Primary review"||g.jobs.length>0);
}

export type ActivityPeriod="Daily"|"Weekly"|"Monthly";
const dateKey=(ms:number)=>new Date(ms).toISOString().slice(0,10);
const DAY=86400000;
function startOf(date:string,period:ActivityPeriod){
  const d=new Date(date+"T00:00:00Z");
  if(period==="Monthly")d.setUTCDate(1);
  if(period==="Weekly")d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
  return d.getTime();
}
function shift(ms:number,period:ActivityPeriod,n:number){
  if(period==="Monthly"){
    const d=new Date(ms);d.setUTCMonth(d.getUTCMonth()+n);return d.getTime();
  }
  return ms+(period==="Weekly"?7:1)*DAY*n;
}
export function creationActivity(jobs:Job[],period:ActivityPeriod){
  const done=jobs.filter(j=>isCreated(j)&&dateValid(j.created));
  if(!done.length)return [];
  const latest=done.reduce((max,j)=>j.created>max?j.created:max,done[0].created);
  const end=startOf(latest,period),length=period==="Daily"?14:12;
  const buckets=Array.from({length},(_,i)=>{
    const ms=shift(end,period,i-length+1);
    return {date:dateKey(ms),until:dateKey(shift(ms,period,1)-DAY),primary:[] as Job[],secondary:[] as Job[]};
  });
  const index=new Map(buckets.map(b=>[b.date,b]));
  for(const j of done){
    const b=index.get(dateKey(startOf(j.created,period)));
    if(b)(j.origin==="TVPB"?b.secondary:b.primary).push(j);
  }
  return buckets;
}
