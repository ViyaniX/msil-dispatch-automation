import {dateValid,istDay,mismatch,type Job} from "./cns-model.ts";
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

/** Show the real workflow verdict for every record previously grouped as "Other". */
export function dashboardErpVerdicts(counts:ReturnType<typeof dashboardCounts>){
  const pending:Job[]=[],verification:Job[]=[],missing:Job[]=[];
  const specific=new Map<string,Job[]>();
  for(const job of counts.unverified){
    if(isPending(job))pending.push(job);
    else if(job.erp==="Verification Pending")verification.push(job);
    else if(!job.erp?.trim())missing.push(job);
    else {
      const status=job.erp.trim();
      const jobs=specific.get(status);
      if(jobs)jobs.push(job);else specific.set(status,[job]);
    }
  }
  const extra=[
    {label:"Pending CNS Creation",items:pending,tone:"other"},
    {label:"ERP Verification Pending",items:verification,tone:"other"},
    {label:"ERP Status Not Recorded",items:missing,tone:"other"},
    ...[...specific].sort(([a],[b])=>a.localeCompare(b)).map(([label,items])=>({label:"ERP status: "+label,items,tone:"other"})),
  ];
  return [
    {label:"ERP Matched",items:counts.matched,tone:"matched"},
    {label:"ERP Mismatch",items:counts.exceptions,tone:"exceptions"},
    ...extra.filter(row=>row.items.length>0),
  ];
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

export type ActivityPeriod="Last 24h"|"Daily"|"Weekly"|"Monthly";
export type ActivityRecord=Pick<Job,"trip"|"code"|"origin"|"cns"|"created"|"time"|"active">&{recordedAt?:string};
const dateKey=(ms:number)=>new Date(ms).toISOString().slice(0,10);
const DAY=86400000,HOUR=3600000,IST=19800000;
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
export function activityWindow(period:ActivityPeriod,now:number){
  const today=istDay(now);
  if(period==="Last 24h")return {from:istDay(now-DAY),to:today};
  const length=period==="Daily"?14:12;
  return {from:dateKey(shift(startOf(today,period),period,1-length)),to:today};
}
const validRecord=(j:ActivityRecord)=>j.active!==false&&!!j.cns&&dateValid(j.created);
export function cnsInstant(j:ActivityRecord){
  return validRecord(j)&&/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(j.time||"")?
    Date.parse(j.created+"T"+j.time+"+05:30"):NaN;
}
// This timestamp is the audit batch time, not the ERP document's CNS date/time.
export function recordedInstant(j:ActivityRecord){
  return validRecord(j)&&typeof j.recordedAt==="string"&&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(j.recordedAt)?
    Date.parse(j.recordedAt):NaN;
}
export const activityClock=(ms:number)=>new Date(ms+IST).toISOString().slice(11,16);
type Bucket={id:string;date:string;until:string;start?:number;end?:number;primary:ActivityRecord[];secondary:ActivityRecord[]};
export function creationActivity(jobs:ActivityRecord[],period:ActivityPeriod,now=Date.now()):Bucket[]{
  const {from,to}=activityWindow(period,now);
  if(period==="Last 24h"){
    const first=now-DAY;
    const buckets:Bucket[]=Array.from({length:6},(_,i)=>{
      const start=first+i*4*HOUR,end=start+4*HOUR;
      return {id:String(i),date:istDay(start),until:istDay(end),start,end,primary:[],secondary:[]};
    });
    const seen=new Set<string>();
    for(const {j,instant} of jobs.map(j=>({j,instant:recordedInstant(j)}))
      .filter(({instant})=>Number.isFinite(instant)&&instant>=first&&instant<=now).sort((a,b)=>a.instant-b.instant)){
      const identity=JSON.stringify([j.trip,j.code]);
      if(seen.has(identity))continue;
      seen.add(identity);
      const b=buckets[Math.min(5,Math.floor((instant-first)/(4*HOUR)))];
      (j.origin==="TVPB"?b.secondary:b.primary).push(j);
    }
    return buckets;
  }
  const done=jobs.filter(j=>validRecord(j)&&j.created>=from&&j.created<=to);
  const end=startOf(to,period),length=period==="Daily"?14:12;
  const buckets:Bucket[]=Array.from({length},(_,i)=>{
    const ms=shift(end,period,i-length+1);
    const date=dateKey(ms),until=dateKey(Math.min(shift(ms,period,1)-DAY,Date.parse(to)));
    return {id:date,date,until,primary:[],secondary:[]};
  });
  const index=new Map(buckets.map(b=>[b.date,b]));
  for(const j of done){
    const instant=cnsInstant(j);
    if(Number.isFinite(instant)&&instant>now)continue;
    const b=index.get(dateKey(startOf(j.created,period)));
    if(b)(j.origin==="TVPB"?b.secondary:b.primary).push(j);
  }
  return buckets;
}
