import {businessKey,type Job,type Log} from "./cns-model.ts";
import {isCnsEligible} from "./cns-engine.ts";
import {recordedInstant,type ActivityRecord} from "./cns-dashboard-metrics.ts";

const HOUR=3600000;
function exactInstant(value:string){
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(value)?Date.parse(value):NaN;
}
export function cnsAging(jobs:Job[],now:number,records:ActivityRecord[]=[]){
  const buckets=[
    {label:"0–6 hours",items:[] as Job[]},{label:"6–12 hours",items:[] as Job[]},
    {label:"12–24 hours",items:[] as Job[]},{label:"24–48 hours",items:[] as Job[]},
    {label:"48+ hours",items:[] as Job[]},{label:"Eligibility time unavailable",items:[] as Job[]}
  ];
  const held:Job[]=[],onTime:Job[]=[],late:Job[]=[],within:Job[]=[],overdue:Job[]=[];
  const recorded=new Map<string,number>();
  for(const row of records){
    const time=recordedInstant(row),key=JSON.stringify([businessKey(row.trip,row.code),row.cns]);
    if(Number.isFinite(time)&&time<=now&&time>=now-24*HOUR)recorded.set(key,Math.min(recorded.get(key)??Infinity,time));
  }
  for(const j of jobs){
    if(!j.active)continue;
    const start=exactInstant(j.eligible||"");
    const done=!!j.cns&&!!j.created;
    if(done){
      const end=recorded.get(JSON.stringify([businessKey(j.trip,j.code),j.cns]));
      if(Number.isFinite(start)&&end!==undefined&&end>=start)(end-start<=24*HOUR?onTime:late).push(j);
      continue;
    }
    if(!isCnsEligible(j)){held.push(j);continue;}
    if(!Number.isFinite(start)||start>now){buckets[5].items.push(j);continue;}
    const hours=(now-start)/HOUR;
    buckets[hours<6?0:hours<12?1:hours<24?2:hours<48?3:4].items.push(j);
    (hours>=24?overdue:within).push(j);
  }
  return {buckets,held,within,overdue,onTime,late};
}

export function mismatchFieldCounts(jobs:Job[]){
  const counts=new Map<string,Set<string>>();
  for(const j of jobs)for(const field of new Set((j.differences??[]).map(d=>d.field))){
    const keys=counts.get(field)??new Set<string>();keys.add(businessKey(j.trip,j.code));counts.set(field,keys);
  }
  return [...counts].map(([field,keys])=>({field,count:keys.size})).sort((a,b)=>b.count-a.count||a.field.localeCompare(b.field));
}
export function recentImportQuality(logs:Log[],source:string,file:string){
  const recent=logs.filter(l=>l.source===source&&["Completed","Review"].includes(l.status))
    .sort((a,b)=>b.at.localeCompare(a.at));
  return {last:recent[0],sameFile:!!file&&recent.some(l=>l.file===file)};
}
