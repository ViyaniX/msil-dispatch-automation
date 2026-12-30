import {businessKey,dateValid,fields,id,istDay,norm,normalized,type Evidence,type Fields,type Log,type State} from "./cns-model.ts";
import {archiveKey} from "./dispatch-cns.ts";
import type {ArchiveRow} from "./dispatch-data.ts";
import {prepare} from "./cns-engine.ts";
import {verify} from "./cns-verify.ts";
import type {Command,Rights} from "./cns-command.ts";
import type {DispatchRecord} from "./types.ts";
import {batchesOf,clusterOf,isMonthly,issuesOf,periodOf,sourceCode,validVin,type Meta} from "./monthly.ts";
import {limits} from "./cns-limits.ts";
import {monthPeriod,sameSob} from "./sob.ts";

export class DispatchError extends Error{}
function check(v:unknown,msg:string):asserts v{if(!v)throw new DispatchError(msg);}
const uuid=()=>crypto.randomUUID();
const text=(v:unknown)=>{
  check(typeof v==="string"&&v.length<=limits.cellChars&&!v.includes("\0"),"Invalid source cell.");
  return v;
};
const clean=(v:unknown)=>text(v).trim();
const identifier=(s:string)=>/^[\p{L}\p{N}][\p{L}\p{N} ./_-]{0,89}$/u.test(s);
const allowedFields=Object.keys(fields["IMP-01"]);
function validate(k:string,v:string){
  if(["trip","vehicle","load"].includes(k))return identifier(v);
  if(k==="vin")return validVin(v);
  if(["invoice","dispatch","created"].includes(k))return dateValid(v);
  if(["tripFreight","secondaryFreight"].includes(k))return /^\d{1,10}(\.\d{1,2})?$/.test(v);
  return !!v;
}
export const monthlyRequest=(cmd:Command)=>isMonthly(cmd.source||"")&&["preview","commit"].includes(cmd.op);
export function hashInput(cmd:Command){
  return JSON.stringify([cmd.source,cmd.headers,cmd.rows?.map(r=>[r.line,r.cells,r.merged,Object.entries(r.fields).sort(([a],[b])=>a.localeCompare(b))])]);
}
export function dispatchCommand(s:State,cmd:Command,r:Rights,log:Log,now:number,history:DispatchRecord[],hash:string,archive:ArchiveRow[]=[]){
  const admin=r.role==="Admin",ops=r.role==="Operations";
  const importing=monthlyRequest(cmd);
  check(admin||ops&&(importing?r.create||r.update:r.update),"Access denied.");
  const work=s.work??={},actor=r.actor,at=log.at,version=s.version+1,action=cmd.op;
  const affected=new Set<string>(),jobs=Object.values(s.jobs).filter(j=>j.active);
  const monthly=Object.entries(s.rows).filter(([,e])=>isMonthly(e.source)&&!e.meta?.removed);
  const byVin=new Map<string,string[]>(),byTrip=new Map<string,string[]>();
  function index(key:string,e:Evidence){
    const vin=id(e.fields.vin),trip=businessKey(clusterOf(e),e.fields.trip);
    if(validVin(vin)){
      if(!byVin.has(vin))byVin.set(vin,[]);
      byVin.get(vin)!.push(key);
    }
    if(!byTrip.has(trip))byTrip.set(trip,[]);
    byTrip.get(trip)!.push(key);
  }
  for(const [key,e] of monthly)index(key,e);
  function touch(e:Evidence,manual=true){
    const m=e.meta??={id:uuid(),batch:"Legacy",period:"",confirmed:!!e.fields.dispatch,manual:false,version:0,createdBy:"",updatedBy:"",updatedAt:""};
    m.manual||=manual;m.updatedBy=actor;m.updatedAt=at;m.version=version;
    return m;
  }
  function affect(e:Evidence){
    if(!e.meta?.hold&&e.fields.trip)affected.add(businessKey(clusterOf(e),e.fields.trip));
  }
  const reason=()=>check(log.reason.length>=4,"Enter a reviewer note of at least four characters.");
  function record(key:string){
    check(typeof key==="string"&&Object.hasOwn(s.rows,key),"Refresh the record.");
    const e=s.rows[key];
    check(isMonthly(e.source)&&!e.meta?.removed,"Select a current monthly record.");
    return e;
  }
  function edit(key:string,k:string,value:string){
    const e=record(key),f=e.fields;
    check(allowedFields.includes(k)&&!["sourceOrigin","created","cns"].includes(k),"Use CNS Management for CNS entries.");
    const v=normalized(e.source,{[k]:clean(value)})[k]||"";
    check(validate(k,v),"Check "+fields["IMP-01"][k]+".");
    if(k==="dispatch")check(v<=istDay(now),"Future dispatch date.");
    if(k==="vin")check(!(byVin.get(v)||[]).some(other=>other!==key&&s.rows[other].source===e.source),"VIN already used in this origin.");
    if(k==="trip"&&v!==f.trip)check(!jobs.some(j=>j.origin===clusterOf(e)&&j.trip===f.trip&&(j.cns||j.remarks)),"This trip has saved CNS details. Reconcile its identity first.");
    affect(e);
    f[k]=v;
    const m=touch(e);
    if(["vin","trip","vehicle","load","invoice"].includes(k)){
      delete m.archiveRef;delete m.recordedDispatch;
    }
    if(k==="dispatch")m.confirmed=true;
    affect(e);
  }
  if(importing){
    const source=cmd.source!,batch=uuid();
    const periods=new Set<string>();
    check(cmd.headers?.length&&cmd.headers.length<=limits.columns&&cmd.rows?.length&&cmd.rows.length<=limits.rows&&hash,"Select a monthly report with headers and data.");
    const headers=cmd.headers.map(text);
    check(!headers.some(h=>["SECFRETAMT","PRIMFRETAMT","CUSTOMERCUSTCODE"].includes(norm(h))),"Wrong source. Select Monthly Trip Details.");
    log.total=cmd.rows.length;
    if(batchesOf(s).some(b=>!b.rolledBack&&b.hash===hash)){
      log.duplicate=log.total;return;
    }
    const seen=new Set<string>(),lines=new Set<number>();
    const origin=source==="IMP-01"?"BID":"TVPB";
    // Pair a consolidated export with its original dispatch only on an unambiguous identity.
    // Empty VINs must also match the load, carrier and invoice. They still require review.
    const identity=(row:{trip:string;vin:string;load:string;vehicle:string;invoice:string})=>
      JSON.stringify([id(row.trip),id(row.vin),id(row.load),norm(row.vehicle||""),row.invoice||""]);
    const historical=new Map<string,ArchiveRow|null>();
    for(const a of archive)if(a.source===origin&&a.trip){
      const k=identity(a);
      historical.set(k,historical.has(k)?null:a);
    }
    let missing=0,repeated=0,cross=0,manual=0,changed=0,invalid=0;
    const held=new Set<string>();
    const reviews=new Set(issuesOf(s).filter(x=>x.status!=="resolved").map(x=>JSON.stringify([x.key,x.field,x.incoming])));
    const existingBlank=new Map(monthly.filter(([,e])=>!validVin(e.fields.vin)).map(([k,e])=>[JSON.stringify([e.source,e.line,e.raw?.values]),k]));
    for(const row of cmd.rows){
      check(Number.isInteger(row.line)&&row.line>0&&!lines.has(row.line)&&row.fields&&Array.isArray(row.cells)&&row.cells.length<=headers.length,"Invalid or repeated source row.");
      lines.add(row.line);
      const raw={headers,values:row.cells.map(text)},values:Fields={};
      for(const k of allowedFields)if(Object.hasOwn(row.fields,k))values[k]=clean(row.fields[k]);
      const f=normalized(source,values),vin=id(f.vin);
      if(f.sourceOrigin)check(sourceCode(f.sourceOrigin)===origin,"Row "+row.line+" belongs to another or unknown origin.");
      const ok=validVin(vin),matches=ok?byVin.get(vin)||[]:[];
      const same=matches.filter(k=>s.rows[k].source===source);
      const collision=matches.some(k=>s.rows[k].source!==source);
      const duplicate=ok&&seen.has(vin);
      if(ok)seen.add(vin);
      if(!ok)missing++;
      if(duplicate)repeated++;
      if(collision)cross++;
      const blankKey=JSON.stringify([source,row.line,raw.values]);
      if(!ok&&existingBlank.has(blankKey)){log.duplicate++;continue;}
      const key=same[0]||uuid(),old=s.rows[key];
      const original=historical.get(identity({trip:f.trip,vin,load:f.load,vehicle:f.vehicle,invoice:f.invoice}));
      const recordedDispatch=original&&dateValid(original.dispatch)?original.dispatch:"";
      const period=periodOf(old?.fields.dispatch)||periodOf(old?.meta?.recordedDispatch||"")||periodOf(recordedDispatch)||
        periodOf(f.dispatch)||periodOf(original?.pendingDate||"")||periodOf(f.invoice);
      if(period)periods.add(period);
      const problems=new Map<string,string>();
      if(!ok)problems.set("vin","Missing or invalid VIN");
      if(!old&&collision)problems.set("vin","VIN also appears in another origin");
      if(duplicate||same.length>1)problems.set("vin","Repeated VIN in this origin");
      for(const k of ["trip","load","vehicle","invoice","dispatch","tripFreight","secondaryFreight"]){
        if((f[k]||["trip","load","vehicle","invoice"].includes(k))&&!validate(k,f[k]||""))problems.set(k,"Missing or invalid "+fields[source][k]);
      }
      if(!f.group&&origin==="BID"&&!f.destination)problems.set("group","Missing exclusive group");
      const merged=(row.merged||[]).map(text);
      if(merged.length)for(const k of merged)if(allowedFields.includes(k))problems.set(k,"Shared merged cell. Verify the row value.");
      if(old){
        for(const k of Object.keys(f))if(f[k]&&f[k]!==old.fields[k]&&k!=="sourceOrigin")problems.set(k,old.meta?.manual?"Manually edited record":"Changed monthly value");
        if(!problems.size){log.duplicate++;continue;}
        if(old.meta?.manual)manual++;
      }
      if([...problems.values()].some(v=>v.startsWith("Missing or invalid")))invalid++;
      if(!old){
        check(admin||r.create,"Import permission required.");
        const meta:Meta={id:key,batch,period,version,confirmed:false,manual:false,createdBy:actor,updatedBy:actor,updatedAt:at,hold:!!problems.size,merged};
        if(original){
          meta.archiveRef=archiveKey(original);
          if(recordedDispatch)meta.recordedDispatch=recordedDispatch;
        }
        const accepted={...f};
        // Supplied dates on TVPB are evidence until an operator confirms exit.
        if(f.dispatch&&origin==="TVPB"){delete accepted.dispatch;problems.set("dispatch","Confirm TVP load exit date");}
        if(f.cns||f.created)problems.set("cns","Check imported CNS in CNS Management");
        const e=s.rows[key]={meta,source,line:row.line,fields:accepted,at,file:log.file,raw};
        index(key,e);affect(e);log.inserted++;
        if(!ok)existingBlank.set(blankKey,key);
      }
      if(!problems.size)continue;
      if(duplicate&&old?.meta?.batch===batch)old.meta.hold=true;
      let added=false;
      for(const [field,why] of problems){
        const incoming=f[field]||"",signature=JSON.stringify([key,field,incoming]);
        if(reviews.has(signature))continue;
        reviews.add(signature);
        const token=uuid();
        work[token]={kind:"review",id:token,batch,key,line:row.line,field,before:old?.fields[field]||"",incoming,raw:values[field]||"",reason:why,status:"pending",note:"",actor,at,version};
        added=true;
      }
      if(added){
        if(old)changed++;
        held.add(key);
        if(log.errors.length<40)log.errors.push("Row "+row.line+" · "+[...new Set(problems.values())].join(", "));
      }else log.duplicate++;
    }
    if(!held.size&&!log.inserted)return;
    const months=[...periods].sort();
    const period=months.length>1?months[0]+" to "+months[months.length-1]:months[0]||"Undated";
    work[batch]={kind:"batch",id:batch,hash,period,source,file:log.file,actor,at,version,count:log.total};
    log.conflicting=held.size;
    log.reason=JSON.stringify({period,changed,invalid,missing,repeated,cross,manual});
  }else if(action==="dispatchEdit"){
    reason();
    check(Array.isArray(cmd.selection)&&cmd.selection.length===1&&cmd.patch&&Object.keys(cmd.patch).length,"Edit one dispatch record at a time.");
    const [{key,version:expected}]=cmd.selection;
    const e=record(key);
    check((e.meta?.version||0)===expected,"Stale record. Refresh first.");
    for(const [k,v] of Object.entries(cmd.patch)){
      check(["dispatch","remarks","delivery","exception","tripFreight","secondaryFreight","dealer","city","vehicle","consignee","consignor","group","invoice","model","engine","production"].includes(k),"Unsupported edit.");
      edit(key,k,v);
    }
    log.total=log.updated=1;
  }else if(action==="dispatchReview"){
    const item=work[cmd.reviewId||""],decision=cmd.decision;
    check(item?.kind==="review"&&item.status!=="resolved"&&decision,"Choose an open mismatch.");
    const e=record(item.key);
    if(decision==="resolved"){
      check(item.decision,"Record a decision before resolving.");
      reason();
    }else if(decision==="under_review"){
      check(!item.decision,"Decision already recorded.");
    }else{
      reason();
      check(!item.decision&&["approved","corrected","rejected"].includes(decision),"Invalid review action.");
      if(decision!=="rejected"){
        check((e.fields[item.field]||"")===item.before||!item.before&&e.meta?.batch===item.batch,"Stored value changed. Reject this proposal and review the current value.");
        const next=decision==="approved"?item.incoming:cmd.value||"";
        if(item.field==="cns"||item.field==="created"){
          check(jobs.some(j=>j.origin===clusterOf(e)&&j.trip===e.fields.trip&&j[item.field as "cns"|"created"]===next&&!!next),"Record or correct the CNS in CNS Management first.");
        }else edit(item.key,item.field,next);
        item.value=next;
      }
      item.decision=decision;
    }
    Object.assign(item,{status:decision,note:log.reason||item.note,actor,at,version});
    const meta=touch(e);
    if(meta.hold&&decision==="resolved"){
      const all=issuesOf(s).filter(v=>v.key===item.key);
      if(all.every(v=>v.status==="resolved")){
        if(all.some(v=>v.decision==="rejected"&&v.batch===meta.batch))meta.removed=true;
        else{
          check(validVin(e.fields.vin)&&identifier(e.fields.trip),"Correct VIN and trip first.");
          meta.hold=false;affect(e);
        }
      }
    }
    log.total=log.updated=1;
  }else if(action==="dispatchRollback"){
    check(admin,"Access denied.");reason();
    const b=work[cmd.batch||""];
    check(b?.kind==="batch"&&!b.rolledBack,"Choose a current batch.");
    const owned=monthly.filter(([,e])=>e.meta?.batch===b.id);
    const ownedKeys=new Set(owned.map(([k])=>k));
    const related=issuesOf(s).filter(i=>ownedKeys.has(i.key)||i.batch===b.id);
    check(related.every(i=>i.version===b.version),"A later mismatch decision requires review.");
    for(const [,e] of owned){
      const trip=businessKey(clusterOf(e),e.fields.trip);
      check(e.meta?.version===b.version&&!jobs.some(j=>j.trip===e.fields.trip&&j.origin===clusterOf(e)&&(j.cns||j.remarks||j.updated||j.corrections))&&
        byTrip.get(trip)?.every(k=>ownedKeys.has(k))&&!Object.values(s.rows).some(x=>!isMonthly(x.source)&&x.fields.trip===e.fields.trip),"Later edits or linked evidence prevent rollback.");
      affect(e);touch(e,false).removed=true;
    }
    for(const item of related)Object.assign(item,{status:"resolved",decision:"rejected",note:log.reason,actor,at,version});
    b.rolledBack=at;log.updated=log.total=owned.length;
  }else if(action==="sob"){
    check(admin,"Access denied.");
    const items=cmd.snapshots??(cmd.snapshot?[cmd.snapshot]:[]);
    check(Array.isArray(items)&&items.length>0&&items.length<=100,"Provide up to 100 SOB snapshots.");
    const old=Object.values(work).filter(v=>v.kind==="sob"),seen=new Set<string>();
    for(const v of items){
      check(v&&["BID","TVPB"].includes(v.cluster)&&clean(v.group)&&clean(v.file)&&[v.from,v.to,v.asOf].every(dateValid)&&v.from<=v.asOf&&v.asOf<=v.to&&v.asOf<=istDay(now)&&Number.isFinite(v.target)&&v.target>=0&&Number.isSafeInteger(v.actual)&&v.actual>=0,"Check source, period, target and achieved CBUs.");
      const period=monthPeriod(v.asOf);
      check(period[0]===v.from&&period[1]===v.to,"Use the reporting calendar month.");
      check(v.scope===undefined||v.scope==="group"||v.scope==="origin"&&v.group==="ALL"&&v.asOf===v.to,"Invalid snapshot scope.");
      check(v.sobPercent===undefined||Number.isFinite(v.sobPercent)&&v.sobPercent>=0&&v.sobPercent<=100,"Invalid SOB percentage.");
      check(v.invoiced===undefined||Number.isSafeInteger(v.invoiced)&&v.invoiced>=0,"Invalid invoiced quantity.");
      check(v.reportedAttainment===undefined||Number.isFinite(v.reportedAttainment)&&v.reportedAttainment>=0,"Invalid attainment.");
      if(v.route!==undefined)text(v.route);
      const group=id(v.group),k=businessKey(v.cluster,group)+"|"+v.asOf+"|"+(v.scope||"group");
      check(!seen.has(k),"Duplicate group and report date.");seen.add(k);log.total++;
      if(old.some(o=>sameSob(o,{...v,group}))){log.duplicate++;continue;}
      const token=uuid();
      work[token]={kind:"sob",id:token,cluster:v.cluster,group,from:v.from,to:v.to,asOf:v.asOf,target:v.target,actual:v.actual,file:v.file,approved:true,actor,at,version,
        ...(v.sobPercent!==undefined?{sobPercent:v.sobPercent}:{}),...(v.invoiced!==undefined?{invoiced:v.invoiced}:{}),...(v.route!==undefined?{route:v.route}:{}),...(v.scope?{scope:v.scope}:{}),...(v.reportedAttainment!==undefined?{reportedAttainment:v.reportedAttainment}:{})};
      log.inserted++;
    }
  }else throw new DispatchError("Unsupported dispatch action.");
  if(affected.size){
    const includes=(trip:string,origin:string)=>affected.has(businessKey(origin,trip));
    const present=new Set(Object.values(s.rows).filter(e=>isMonthly(e.source)&&!e.meta?.hold&&!e.meta?.removed).map(e=>businessKey(clusterOf(e),e.fields.trip)));
    for(const j of jobs)if(includes(j.trip,j.origin)&&!present.has(businessKey(j.origin,j.trip)))j.active=false;
    prepare(s,at,history,undefined,false,includes);
    if(Object.values(s.rows).some(e=>e.source==="IMP-06"))verify(s,j=>includes(j.trip,j.origin));
  }
}
