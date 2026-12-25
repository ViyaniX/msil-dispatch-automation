import {businessKey,id,type Job,type State} from "./cns-model.ts";
import type {ArchiveRow} from "./dispatch-data.ts";
import type {RecordRow} from "./monthly.ts";

export type CnsValues={cns:string;created:string};
export type CnsChange={target:string;before:CnsValues;proposal:CnsValues;revision:number};
export type CnsDecision={
  id:string;kind:"cns";target:string;version:number;original:CnsValues;current:CnsValues;
  proposal:CnsValues;status:"Pending"|"Approved"|"Rejected";
  actor:string;at:string;reason:string;reviewer?:string;reviewedAt?:string;note?:string;
};
export const sameCns=(a:CnsValues,b:CnsValues)=>(a.cns??"")===(b.cns??"")&&(a.created??"")===(b.created??"");
export const valuesOf=(r:CnsValues)=>({cns:r.cns||"",created:r.created||""});
export const archiveKey=(a:ArchiveRow)=>"archive:"+JSON.stringify([a.source,a.line,id(a.trip),id(a.vin),id(a.load)]);
export const jobKey=(j:Job)=>"job:"+j.origin+businessKey(j.trip,j.code);
export function cnsIndex(s:State){
  const index=new Map<string,CnsDecision>();
  for(const item of Object.values(s.work||{}))if(item.kind==="cns")index.set(item.target,item);
  return index;
}
export function cnsTargets(row:RecordRow){
  const ref=row.key.startsWith("archive:")?row.key:row.e.meta?.archiveRef;
  if(ref&&(!row.linked.length||((row.cns||row.created)&&!row.linked.some(j=>j.cns||j.created))))
    return [{target:ref,label:"Historical CNS",values:valuesOf(row)}];
  return row.linked.map(job=>({target:jobKey(job),label:"CNS "+(job.code||"Unmapped"),values:valuesOf(job)}));
}
export function approvalStatus(row:RecordRow,index:Map<string,CnsDecision>){
  const targets=cnsTargets(row);
  if(!targets.length)return "Unlinked";
  const states=targets.map(({target,values})=>{
    const d=index.get(target);
    return d&&sameCns(values,d.current)?d.status:"Unreviewed";
  });
  if(states.includes("Pending"))return "Pending";
  if(states.includes("Rejected"))return "Rejected";
  return states.every(s=>s==="Approved")?"Approved":"Unreviewed";
}
