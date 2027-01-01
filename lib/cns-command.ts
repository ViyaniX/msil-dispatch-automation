import {dispatchColumns,dispatchValues} from "./monthly-register.ts";
import {dispatchCommand,DispatchError,monthlyRequest} from "./monthly-command.ts";
import {archiveKey,cnsIndex,jobKey,sameCns,valuesOf,type CnsChange,type CnsDecision} from "./dispatch-cns.ts";
import type {ArchiveRow} from "./dispatch-data.ts";
import type {Action} from "./monthly.ts";
import {limits,rowLimitMessage} from "./cns-limits.ts";
import {correctionKey,equivalentField,canApproveMismatchField,bulkApprovalLimit,amounts,businessKey,dates,dateValid,fields,id,mismatch,istDay,norm,normalized,primaryErpName,sourceNames,type Evidence,type Fields,type Input,type Log,type Settings,type Source,type State} from "./cns-model.ts";
import {planErpEntries,queryKey,verify,type ErpProposal} from "./cns-verify.ts";
import {canRecordCns,evidenceKey,pendingDirectTrips,prepare,repairSecondaryDates,status,optionalFreight,freightEligibilityIssue} from "./cns-engine.ts";
import {transporterList,secondaryReasons,secondaryEvidence} from "./cns-secondary.ts";
import type {DispatchRecord} from "./types.ts";

import {featureEnabled,canReconcile,permitsOperation,type FeatureFlags} from "./feature-access.ts";
export type Rights={role:string;actor:string;create:boolean;update:boolean;features?:FeatureFlags};
export type Change={entity:string;key:string;before:unknown;after:unknown};
export type ReviewAction={field:string;action:"Approve"|"Reject"|"Update";value?:string};
export type FieldApprovalItem={trip:string;code:string;cns:string;system:string;erp:string};
export type Command=Action&{op:string; dispatchFill?:{key:string;values:{key:string;value:string}[]};fieldApproval?:{field:string;items:FieldApprovalItem[]};dispatchCns?:CnsChange&{action:"Submit"|"Approve"|"Reject"};review?:{trip:string;code:string;actions:ReviewAction[]};headers?:string[];source?:Source;rows?:Input[];version?:number;file?:string;reason?:string;settings?:Settings;mapping?:Settings["customers"][number]};
export const allowed=(r:Rights)=>["Admin","Operations","Management","Billing","Accounting"].includes(r.role);
export function canImport(r:Rights,source:Source){
  if(source==="IMP-06"&&r.role==="Operations")return canReconcile(r);
  return r.role==="Admin"||r.role==="Operations"&&(r.create||r.update)||
    (r.role==="Billing"||r.role==="Accounting")&&source==="IMP-06";
}
export function canEdit(r:Rights){return ["Admin","Billing","Operations"].includes(r.role)&&featureEnabled(r,"editCns");}
export class Invalid extends Error{}
function requireValid(value:unknown,msg:string):asserts value{if(!value)throw new Invalid(msg);}
function clean(s:string,max:number=limits.cellChars){
  requireValid(typeof s==="string"&&s.length<=max&&!/[\p{Cc}]/u.test(s),"Invalid field or field length.");
  return s.trim();
}
const identifier=(s:string)=>/^[\p{L}\p{N}][\p{L}\p{N} ._/-]{0,89}$/u.test(s)&&!/^\d+(\.\d+)?E[+-]\d+$/i.test(s);
function settings(c:Settings){
  requireValid(c?.addresses&&Array.isArray(c.customers)&&c.customers.length<=2000,"Invalid configuration.");
  const list=(a:string[])=>{requireValid(Array.isArray(a),"Check lists.");return [...new Set(a.map(v=>id(clean(v))).filter(Boolean))];};
  const billed=list(c.billed),pending=list(c.pending),notBill=list(c.notBill),branch=id(clean(c.branch));
  const flags=[...billed,...pending,...notBill];
  requireValid(identifier(branch)&&flags.length===new Set(flags).size,"Check branch and overlapping billing flags.");
  const tli=list(["TLI","T335","Transystem Logistics International Pvt Ltd",...c.tli]);
  const customers=c.customers.map(m=>{
    const name=clean(m.name),code=id(clean(m.code)),customer=clean(m.customer)||name;
    requireValid(norm(name)&&!tli.some(t=>norm(t)===norm(name))&&identifier(code)&&customer&&!primaryErpName(code)&&code!=="1001","Invalid or reserved customer mapping.");
    return {name,code,customer};
  });
  const dealerGroups=list(c.dealerGroups);
  requireValid(!dealerGroups.some(k=>["TVPB","TVPN"].includes(k)),"Stockyards cannot be dealer groups.");
  return {customers,branch,tli,dealerGroups,billed,pending,notBill,addresses:{TVPB:clean(c.addresses.TVPB),TVPN:clean(c.addresses.TVPN)}};
}
function validate(f:Fields,now:number){
  if(!identifier(f.trip||""))return "Missing or invalid Trip No";
  if([f.code,f.cns,f.vin,f.load,f.secondLoad].some(x=>x&&!identifier(x)))return "Invalid identifier";
  if(dates.some(k=>f[k]&&!dateValid(f[k])))return "Invalid date";
  if(amounts.some(k=>f[k]&&!/^\d{1,10}\.\d\d$/.test(f[k])))return "Invalid freight amount";
  if(f.time&&!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(f.time))return "Use HH:mm or HH:mm:ss IST";
  if(f.created&&(f.created>istDay(now)||f.time&&Date.parse(f.created+"T"+f.time+"+05:30")>now))return "Future CNS creation";
  return "";
}
function recordEntries(s:State,rows:Input[],log:Log,now:number,op:string,r:Rights,history:DispatchRecord[]){
  const occupied=new Set(Object.values(s.jobs).filter(j=>j.cns).map(j=>j.cns));
  const seen=new Set<string>();
  for(const row of rows){
    const f=row.fields,k=businessKey(f.trip,f.code),j=s.jobs[k];
    const prefix="Row "+row.line+" · ";
    requireValid(j?.active&&!seen.has(k),prefix+"Choose a unique current requirement.");
    seen.add(k);
    if(op==="note"){
      requireValid(f.remarks,prefix+"Enter remarks.");
      j.remarks=f.remarks;log.updated++;continue;
    }
    const error=validate(f,now);
    requireValid(!error,prefix+error);
    requireValid(f.created&&f.cns,prefix+"Enter both CNS date and number.");
    if(op==="correct")requireValid(r.role==="Admin"&&log.reason.length>=5&&j.cns,"An administrator and a correction reason are required.");
    else if(op==="erp")requireValid(j.code&&!j.cns&&!j.created,prefix+"ERP can fill only blank entries with a customer code.");
    else requireValid(canRecordCns(j),prefix+"Resolve dependencies first or use an authorized correction.");
    // Only server-selected ERP entries may introduce another owner of a number.
    if(op==="erp")j.erpIssued=true;
    else if(f.cns!==j.cns){
      requireValid(!occupied.has(f.cns),prefix+"Duplicate CNS Number");
      delete j.erpIssued;
    }
    requireValid(!history.some(v=>v.CNS_Number&&id(String(v.CNS_Number))===f.cns&&(id(String(v["Trip No"]))!==j.trip||v.cluster!==j.origin)),prefix+"CNS number already recorded on another dispatch.");
    occupied.add(f.cns);
    j.cns=f.cns;j.created=f.created;j.time=f.time||"";j.updated=log.at;j.by=log.actor;
    if(f.remarks!==undefined)j.remarks=f.remarks;
    j.status=status(j);j.erp="Verification Pending";j.erpError="";j.differences=[];j.bill="";
    if(op!=="erp")log.updated++;
  }
}
function rawValue(v:string){
  requireValid(typeof v==="string"&&v.length<=limits.cellChars&&!v.includes("\0"),"Invalid raw cell.");
  return v;
}
function importScope(s:State,source:Source,rows:Input[],now:number){
  if(source==="IMP-06"){
    // A trip may have both 1070 and 1069. Keep same-trip alternatives for
    // mismatch review only while a recorded CNS lacks an exact candidate.
    const recorded=Object.values(s.jobs).filter(j=>j.active&&j.cns&&j.created);
    const trips=new Set(recorded.map(j=>j.trip));
    const required=new Set(recorded.map(j=>businessKey(j.trip,j.cns)));
    const missing=new Set(required);
    // Verification also uses earlier uploads. An already covered trip does
    // not need unrelated numbers from a later partial report.
    for(const e of Object.values(s.rows)){
      if(e.source==="IMP-06"&&!e.error&&e.fields.branch===s.settings.branch)
        missing.delete(businessKey(e.fields.trip,e.fields.cns));
    }
    for(const {fields:f} of rows){
      if(f.branch===s.settings.branch&&trips.has(f.trip)&&!validateErp(f,now))
        missing.delete(businessKey(f.trip,f.cns));
    }
    const fallback=new Set(recorded.filter(j=>missing.has(businessKey(j.trip,j.cns))).map(j=>j.trip));
    return (f:Fields)=>{
      if(f.branch&&f.branch!==s.settings.branch)return false;
      if(!f.trip)return true; // Report missing identifiers as validation errors.
      return trips.has(f.trip)&&(!f.cns||fallback.has(f.trip)||required.has(businessKey(f.trip,f.cns)));
    };
  }
  if(source==="IMP-03"||source==="IMP-04"||source==="IMP-05"){
    const monthly=source==="IMP-05"?"IMP-02":"IMP-01";
    const trips=new Set(Object.values(s.rows).filter(e=>e.source===monthly&&!e.error&&!e.meta?.hold&&!e.meta?.removed).map(e=>e.fields.trip));
    return (f:Fields)=>!f.trip||trips.has(f.trip);
  }
  return ()=>true;
}
function validateErp(f:Fields,now:number){
  return validate({trip:f.trip,cns:f.cns,created:f.created},now)||
    (!f.branch||!f.cns||!f.created?"Missing ERP branch, CNS number or date":"");
}
function ingest(s:State,cmd:Command,source:Source,rows:Input[],log:Log,r:Rights,now:number){
  const erp=source==="IMP-06";
  const otherMonthly=source==="IMP-01"?"IMP-02":source==="IMP-02"?"IMP-01":undefined;
  const yard=source==="IMP-03"?"TVPB":source==="IMP-04"?"TVPN":undefined;
  const affected=new Set<string>(),newVins=new Set<string>(),secondaryLoads=new Set<string>();
  const origin=source==="IMP-02"||source==="IMP-05"?"TVPB":"BID";
  let wrongYard=0;
  const headers=cmd.headers?.map(rawValue);
  if(headers)requireValid(headers.length>0&&headers.length<=limits.columns&&headers.length*rows.length<=limits.cells,"Check the report dimensions.");
  const seen=new Set<string>();
  const inScope=importScope(s,source,rows,now);
  if(erp){
    const known=new Set(Object.values(s.jobs).filter(j=>j.active).map(j=>j.trip));
    const skipped=rows.filter(({fields:f})=>known.has(f.trip)&&f.branch&&f.branch!==s.settings.branch).length;
    if(skipped)log.errors.push("Branch Code mismatch for "+skipped+" rows on known trips. Only "+s.settings.branch+" rows can reconcile.");
  }
  // Older layouts may have omitted SEC_LOAD_NO or VIN from the stored key.
  // Reuse the original audit key only for one unambiguous recovered movement.
  const aliases=new Map<string,string|null>();
  if(source==="IMP-05"){
    const keys=Object.keys(s.rows).filter(k=>s.rows[k].source===source);
    secondaryEvidence(keys.map(k=>s.rows[k])).forEach((e,i)=>{
      const canonical=evidenceKey(source,e.fields);
      aliases.set(canonical,aliases.has(canonical)?null:keys[i]);
    });
  }
  for(const {line,cells,fields:f} of rows){
    if(!inScope(f)){log.ignored++;continue;}
    if(yard&&f.trip){
      const job=s.jobs[businessKey(f.trip,"1070")];
      if(!job?.active||job.origin!=="BID"||job.tvp!==yard){
        log.ignored++;
        if(job?.active&&job.tvp&&job.tvp!==yard)wrongYard++;
        continue;
      }
    }
    const problem=erp?validateErp(f,now):validate(f,now);
    if(problem){
      log.rejected++;log.errors.push("Row "+line+" · "+problem);
      continue;
    }
    const raw=headers&&cells?{headers,values:cells.map(rawValue)}:undefined;
    requireValid(!headers||raw&&raw.values.length<=headers.length,"The original source cells are required.");
    const canonical=evidenceKey(source,f);
    const original=aliases.get(canonical);
    requireValid(original!==null,"Conflicting Secondary source records. Review the trip, secondary load and VIN.");
    const key=original??canonical;
    const old=s.rows[key];
    if(!old&&otherMonthly&&f.vin&&s.rows[evidenceKey(otherMonthly,f)]){
      log.conflicting++;
      log.errors.push("Row "+line+" · Trip and VIN already exist in "+sourceNames[otherMonthly]+". Check the import source.");
      continue;
    }
    const merged=erp?f:{...old?.fields,...f};
    if(source==="IMP-05"&&raw&&!f.secondaryGrossFreight)delete merged.secondaryGrossFreight;
    if(raw&&(source==="IMP-03"||source==="IMP-04")){
      delete merged.primaryFreight;
      if(!f.primaryGrossFreight)delete merged.primaryGrossFreight;
      if(!f.secondFreight)delete merged.secondFreight;
    }
    const sameData=old&&Object.keys(merged).every(k=>merged[k]===old.fields[k])&&Object.keys(old.fields).length===Object.keys(merged).length;
    // JSONB may reorder object keys. Only the column and cell order matters.
    const previous=old?.raw;
    if(sameData&&(!raw||previous&&previous.headers.length===raw.headers.length&&
      raw.headers.every((h,i)=>h===previous.headers[i]&&(["SNO","SLNO"].includes(norm(h))||
        (raw.values[i]??"")===(previous.values[i]??""))))){
      seen.add(key);
      log.duplicate++;continue;
    }
    if(seen.has(key)){
      if(erp&&queryKey(old.fields)===queryKey(merged)){log.duplicate++;continue;}
      log.conflicting++;log.errors.push("Row "+line+" · Conflicting source rows for the same identifier. Review before committing.");continue;
    }
    seen.add(key);
    if(r.role==="Operations")requireValid(erp||old?r.update:r.create,"Import or update permission required.");
    if(old)log.updated++;else log.inserted++;
    const item:Evidence={source,line,fields:merged,at:log.at,file:log.file,raw};
    s.rows[key]=item;
    // Retain changes to unmapped source columns without rebuilding unrelated CNS details.
    if(sameData&&otherMonthly)continue;
    affected.add(businessKey(f.trip,origin));
    if(!old&&otherMonthly&&f.vin)newVins.add(f.vin);
    if(source==="IMP-05"){
      if(f.vin)newVins.add(f.vin);
      if(f.secondLoad)secondaryLoads.add(f.secondLoad);
    }
  }
  if(wrongYard)log.errors.push("Skipped "+wrongYard+" rows for the other stockyard. Check "+sourceNames[yard==="TVPB"?"IMP-04":"IMP-03"]+".");
  if((log.conflicting||!erp&&log.rejected)&&cmd.op==="commit")throw new Invalid("Resolve invalid or conflicting rows before committing.");
  // New VIN collisions affect both monthly movements. Secondary freight can
  // also explain a missing trip through a shared VIN or secondary load.
  if(newVins.size||secondaryLoads.size)for(const {source:kind,fields:f} of Object.values(s.rows)){
    if(kind==="IMP-01"&&otherMonthly&&newVins.has(f.vin))affected.add(businessKey(f.trip,"BID"));
    if(kind==="IMP-02"&&(newVins.has(f.vin)||secondaryLoads.has(f.load)))affected.add(businessKey(f.trip,"TVPB"));
  }
  return affected;
}

function reviewDispatchCns(s:State,cmd:Command,r:Rights,log:Log,now:number,history:DispatchRecord[],archive:ArchiveRow[]){
  const change=cmd.dispatchCns;
  requireValid(change&&!cmd.source&&["Submit","Approve","Reject"].includes(change.action),"Invalid CNS action.");
  const {target,action,proposal,before}=change;
  requireValid(r.role==="Admin"||action==="Submit"&&(r.role==="Billing"||r.role==="Operations"&&r.update),"Access denied.");
  const job=Object.values(s.jobs).find(j=>j.active&&jobKey(j)===target);
  const archived=archive.find(a=>archiveKey(a)===target);
  const source=job||archived;
  requireValid(source&&source.trip,"This dispatch is unavailable. Refresh and retry.");
  const index=cnsIndex(s),last=index.get(target);
  const original=valuesOf(source);
  const previous=last&&sameCns(job?last.current:last.original,original)?last:undefined;
  const current=previous?.current||original;
  requireValid(sameCns(before,current)&&change.revision===(previous?.version||0),"CNS changed. Reopen the review.");
  const values={cns:id(clean(proposal.cns)),created:clean(proposal.created)};
  const pending=previous?.status==="Pending";
  requireValid(action!=="Reject"||pending,"No pending update.");
  requireValid(!pending||action!=="Submit"&&sameCns(previous.proposal,values),"Review the pending update first.");
  requireValid(action!=="Submit"||!sameCns(current,values),"Change a CNS field first.");
  requireValid(log.reason.length>=5,"Enter a review reason of at least five characters.");
  const fields={trip:source.trip,code:job?.code||"",...values};
  if(action!=="Reject"){
    const error=validate(fields,now);
    requireValid(values.cns&&values.created&&!error,error||"Enter both CNS number and date.");
    if(values.cns!==id(current.cns)){
      const duplicate=Object.values(s.jobs).some(j=>j!==job&&id(j.cns)===values.cns)||archive.some(a=>{
        if(a===archived)return false;
        const saved=index.get(archiveKey(a));
        return id(saved&&sameCns(saved.original,a)?saved.current.cns:a.cns)===values.cns;
      });
      requireValid(!duplicate,"Duplicate CNS Number. Check the original or ERP evidence.");
    }
  }
  const applied=action==="Approve"?values:current;
  if(job&&action==="Approve"&&!sameCns(current,applied)){
    recordEntries(s,[{line:1,fields}],log,now,job.cns?"correct":"manual",r,history);
    if(Object.values(s.rows).some(e=>e.source==="IMP-06"&&!e.error&&e.fields.trip===job.trip))
      verify(s,j=>j.trip===job.trip);
  }
  const entry:CnsDecision={
    kind:"cns",target,id:last?.id||crypto.randomUUID(),version:s.version+1,
    original:previous?.original||original,current:applied,proposal:values,
    status:action==="Approve"?"Approved":action==="Reject"?"Rejected":"Pending",
    actor:pending?previous.actor:r.actor,at:pending?previous.at:log.at,reason:pending?previous.reason:log.reason,
    ...(action==="Submit"?{}:{reviewer:r.actor,reviewedAt:log.at,note:log.reason})
  };
  (s.work??={})[entry.id]=entry;
  log.total=log.updated=1;
  log.source="CNS review "+entry.status;
}

export function runCns(state:State,cmd:Command,r:Rights,now:number,history:DispatchRecord[]=[],hash?:string,archive:ArchiveRow[]=[]){
  requireValid(allowed(r)&&permitsOperation(r,cmd.op,cmd.source),"Access denied.");
  requireValid(cmd.version===state.version,"Data changed. Refresh and preview again.");
  const s=structuredClone(state),correction=cmd.op==="correct",manual=cmd.op==="manual"||cmd.op==="note"||correction;
  const source=manual?"BULK":cmd.source;
  const at=new Date(now).toISOString();
  let proposals:ErpProposal[]|undefined;
  const log:Log={source:correction?"Admin correction":manual?"Individual":cmd.op==="export"||cmd.op==="config"?cmd.op:source||cmd.op,file:clean(cmd.file||""),actor:r.actor,at,status:"Completed",
    total:0,inserted:0,duplicate:0,updated:0,ignored:0,rejected:0,unmatched:0,conflicting:0,matched:0,errors:[],reason:clean(cmd.reason||"")};
  if(cmd.op==="dispatchFill"){
    requireValid(r.role==="Admin"||r.role==="Operations"&&r.update,"Access denied.");
    const input=cmd.dispatchFill;
    requireValid(input&&typeof input.key==="string"&&Object.hasOwn(s.rows,input.key),"Select an existing monthly record.");
    const e=s.rows[input.key];
    requireValid((e.source==="IMP-01"||e.source==="IMP-02")&&!e.error&&!e.meta?.removed,"Select a current monthly record.");
    requireValid(Array.isArray(input.values)&&input.values.length>0&&input.values.length<=128&&log.reason.length>=4,"Provide missing values and a review note.");
    const schema=new Set(dispatchColumns(s).map(c=>c.key)),current=dispatchValues(e),seen=new Set<string>();
    const updates:NonNullable<typeof e.dispatchSupplement>=[];
    for(const item of input.values){
      requireValid(item&&typeof item.key==="string"&&schema.has(item.key)&&item.key!=="SNO"&&!seen.has(item.key)&&!current[item.key]?.trim(),"Only missing monthly report fields may be filled. Refresh first.");
      requireValid(typeof item.value==="string"&&item.value.trim().length>0&&item.value.length<=512&&!item.value.includes("\0"),"Enter a valid field value.");
      seen.add(item.key);
      updates.push({key:item.key,value:item.value.trim(),actor:r.actor,at,reason:log.reason});
    }
    e.dispatchSupplement=[...(e.dispatchSupplement||[]),...updates];
    log.total=log.updated=updates.length;
    log.source="Dispatch field completion";
  }else if(cmd.op==="dispatchCns"){
    reviewDispatchCns(s,cmd,r,log,now,history,archive);
  }else if(["dispatchEdit","dispatchReview","dispatchRollback","sob"].includes(cmd.op)||monthlyRequest(cmd)&&(hash!==undefined||cmd.period!==undefined||!!s.work)){
    try{dispatchCommand(s,cmd,r,log,now,history,hash||"",archive);}
    catch(e){if(e instanceof DispatchError)throw new Invalid(e.message);throw e;}
  }else if(cmd.op==="approveMismatchField"){
    requireValid(r.role==="Admin","Access denied.");
    const batch=cmd.fieldApproval;
    requireValid(batch&&equivalentField(batch.field),"Only consignee names and addresses can be approved for equivalence.");
    requireValid(Array.isArray(batch.items)&&batch.items.length>0&&batch.items.length<=bulkApprovalLimit&&log.reason.length>=5,
      "Select up to "+bulkApprovalLimit+" differences and explain your approval.");
    const selected=new Map<string,FieldApprovalItem>();
    for(const item of batch.items){
      requireValid(item&&typeof item==="object","Invalid selection.");
      const key=businessKey(clean(item.trip),clean(item.code));
      requireValid(!selected.has(key),"Duplicate records in the selection.");
      clean(item.cns);clean(item.system);clean(item.erp);
      selected.set(key,item);
    }
    const includes=(j:import("./cns-model.ts").Job)=>selected.has(businessKey(j.trip,j.code));
    verify(s,includes);
    for(const [key,item] of selected){
      const j=s.jobs[key];
      const d=j?.differences?.find(v=>v.field===batch.field);
      requireValid(j&&d&&canApproveMismatchField(j,d)&&j.cns===item.cns&&d.system===item.system&&d.erp===item.erp,
        "A selected difference is no longer eligible or has changed. Refresh and preview again.");
      j.reviews=(j.reviews||[]).filter(v=>v.field!==d.field);
      j.reviews.push({...d,decision:"Approve",branch:s.settings.branch,code:j.code,cns:j.cns,actor:r.actor,at,reason:log.reason});
    }
    verify(s,includes);
    for(const key of selected.keys()){
      requireValid(s.jobs[key].reviews?.some(v=>v.field===batch.field&&v.decision==="Approve")&&
        !s.jobs[key].differences?.some(d=>d.field===batch.field),"Approval could not be verified. No changes saved.");
    }
    log.source="Bulk mismatch field approval";
    log.total=log.updated=selected.size;
    log.matched=[...selected.keys()].filter(key=>s.jobs[key].erp==="Matched").length;
    log.unmatched=log.total-log.matched;
    log.reason=batch.field+" - "+log.reason;
  }else if(cmd.op==="review"){
    requireValid(r.role==="Admin","Access denied.");
    const review=cmd.review;
    requireValid(review&&Array.isArray(review.actions)&&review.actions.length&&review.actions.length<=4&&log.reason.length>=5,"Choose the differences and explain your decision.");
    const key=businessKey(clean(review.trip),clean(review.code)),j=s.jobs[key];
    requireValid(j?.active&&j.cns&&j.created,"Select an issued CNS.");
    verify(s,job=>job===j);
    requireValid(j.erp==="Mismatch Found"&&!j.differences?.some(d=>["ERP Customer Code Mismatch","CNS Number Mismatch"].includes(d.field)),
      "Resolve the CNS number or ERP customer mapping before reviewing other fields.");
    const seen=new Set<string>();
    for(const item of review.actions){
      const d=j.differences?.find(d=>d.field===item.field);
      requireValid(d&&!seen.has(d.field),"Refresh the current mismatches before reviewing.");
      seen.add(d.field);
      if(item.action==="Update"){
        const column=correctionKey(d.field,j.code),value=clean(item.value||"");
        requireValid(column&&value&&value!==d.system,"Enter a changed value for a supported mismatch.");
        if(column==="invoice")requireValid(dateValid(value)&&value<=istDay(now),"Check the invoice date.");
        if(column==="vehicle"||column==="secondVehicle")requireValid(identifier(value),"Check the carrier number.");
        requireValid(norm(value),"Enter a valid field value.");
        const corrections=j.corrections??={};
        corrections[column]={original:corrections[column]?.original??j[column],value};
        j[column]=value;
      }else{
        requireValid(equivalentField(d.field)&&(item.action==="Approve"||item.action==="Reject"),"Only consignee names and addresses can be reviewed for equivalence.");
        requireValid(item.action==="Reject"||norm(d.system)&&norm(d.erp),"Missing values cannot be approved.");
        j.reviews=(j.reviews||[]).filter(v=>v.field!==d.field);
        j.reviews.push({...d,decision:item.action,branch:s.settings.branch,code:j.code,cns:j.cns,actor:r.actor,at,reason:log.reason});
      }
    }
    verify(s,job=>job===j);
    log.source="Mismatch review";
    log.total=log.updated=1;
    log.matched=Number(s.jobs[key].erp==="Matched");log.unmatched=1-log.matched;
    log.reason=review.actions.map(a=>a.action+" "+a.field).join(", ")+" - "+log.reason;
  }else if(cmd.op==="repairSecondaryDates"){
    requireValid(r.role==="Admin"||r.role==="Operations"&&r.update,"Access denied.");
    Object.assign(log,repairSecondaryDates(s,history));
    log.source="Secondary dispatch dates";
    log.reason="Repaired unconfirmed Secondary dispatch dates using matched SEC_LOAD_DATE only.";
  }else if(cmd.op==="reprocessSecondary"||cmd.op==="mapPrimaryTpt"){
    requireValid(r.role==="Admin"||cmd.op==="reprocessSecondary"&&r.role==="Operations"&&r.update,"Access denied.");
    if(cmd.op==="mapPrimaryTpt"){
      requireValid(cmd.mapping,"Select a primary transporter.");
      const name=clean(cmd.mapping.name),code=id(clean(cmd.mapping.code)),customer=clean(cmd.mapping.customer);
      requireValid(customer&&code&&norm(name)&&transporterList(s).some(item=>norm(item.name)===norm(name)),
        "Select an imported transporter and provide the verified ERP customer name and code.");
      const customers=s.settings.customers.filter(c=>norm(c.name)!==norm(name));
      const validated=settings({...s.settings,customers:[...customers,{name,code,customer}]});
      s.settings.customers=validated.customers;
      log.source="Primary TPT mapping";
      log.reason="Mapped "+name+" to "+customer+" ("+code+").";
    }else{
      log.source="Secondary reprocessing";
      log.reason=log.reason||"Reprocessed stored Secondary monthly and freight reports.";
    }
    prepare(s,at,history,undefined,true);
    if(Object.values(s.rows).some(e=>e.source==="IMP-06"))verify(s,j=>j.origin==="TVPB");
    const jobs=Object.values(s.jobs).filter(j=>j.active&&j.origin==="TVPB");
    log.total=jobs.length;
    log.matched=jobs.filter(j=>j.secondaryInfo?.matched&&!j.issues.includes(secondaryReasons.conflict)).length;
    log.unmatched=log.total-log.matched;
    log.updated=jobs.filter(j=>JSON.stringify(j)!==JSON.stringify(state.jobs[businessKey(j.trip,j.code)])).length;
    if(jobs.some(j=>j.issues.length))log.status="Review";
  }else if(cmd.op==="reprocessFreight"){
    requireValid(r.role==="Admin"||r.role==="Operations"&&r.update,"Access denied.");
    const calculated=structuredClone(s);
    prepare(calculated,at,history);
    for(const [key,j] of Object.entries(s.jobs)){
      if(!j.active)continue;
      const next=calculated.jobs[key];
      const matched=!!next?.active&&next.origin===j.origin;
      if(!matched&&!optionalFreight(j))continue;
      log.total++;
      const before=JSON.stringify(j);
      const freightIssue=freightEligibilityIssue;
      if(matched&&next){
        j.amount=next.amount;
        j.freightSource=next.freightSource;
        j.issues=[...new Set([...j.issues.filter(issue=>!freightIssue(issue)),...next.issues.filter(freightIssue)])];
      }
      if(optionalFreight(j))j.issues=j.issues.filter(issue=>!freightIssue(issue));
      else if(j.amount===null&&!j.issues.some(freightIssue))j.issues.push("Freight pending");
      if(!j.eligible&&!j.issues.length&&(optionalFreight(j)||!next?.issues.length))j.eligible=at;
      j.status=status(j);
      if(JSON.stringify(j)!==before)log.updated++;
    }
    // Add the newly recognized TLI second-leg requirement only when retained
    // primary/second-leg evidence is complete; never replace existing CNS.
    const issuedSecondary=new Set(Object.values(s.jobs).filter(v=>v.origin==="TVPB"&&v.active&&!!v.cns).map(v=>v.trip));
    for(const [key,j] of Object.entries(calculated.jobs)){
      if(s.jobs[key]||!j.active||j.origin!=="BID"||j.code!=="1069"||j.kind!=="TLI second leg"||j.issues.length)continue;
      const stockyard=s.jobs[businessKey(j.trip,"1070")];
      if(!stockyard?.active||stockyard.origin!=="BID"||issuedSecondary.has(j.trip))continue;
      s.jobs[key]=j;log.inserted++;
    }
    if(Object.values(s.rows).some(e=>e.source==="IMP-06"))verify(s,j=>!!j.cns&&!!j.created);
    log.source="Freight reprocessing";
    log.reason="Recalculated existing requirements from retained freight evidence without changing existing CNS entries or trip keys; complete TLI second-leg evidence can add a missing 1069 requirement.";
  }else if(cmd.op==="directDealers"){
    requireValid(r.role==="Admin"||r.role==="Operations"&&r.update,"Access denied.");
    const trips=pendingDirectTrips(s);
    requireValid(trips.size,"No direct dealer trips need reclassification.");
    prepare(s,at,history,trips);
    if(Object.values(s.rows).some(e=>e.source==="IMP-06"))verify(s,j=>j.code==="1068"&&trips.has(j.trip));
    log.source="Primary direct dealers";
    log.reason="Reclassified unassigned BID trips from Monthly Trip Details – Primary using Dealer Name and Exclusive Group.";
    log.total=trips.size;
    log.updated=[...trips].filter(t=>s.jobs[businessKey(t,"1068")]?.active).length;
  }else if(cmd.op==="config"){
    requireValid(r.role==="Admin"&&log.reason&&cmd.settings,"Admin and change reason required.");
    s.settings=settings(cmd.settings);
    prepare(s,at,history);
    if(Object.values(s.rows).some(e=>e.source==="IMP-06"))verify(s);
  }else if(cmd.op==="verify"){
    requireValid(canImport(r,"IMP-06")&&(r.role!=="Operations"||r.update),"Access denied.");
    requireValid(Object.values(s.rows).some(e=>e.source==="IMP-06"),"Import ERP Query Details first.");
    verify(s);
  }else if(cmd.op==="export"){
    requireValid(log.file,"Export name required.");
  }else{
    requireValid(source&&Object.hasOwn(sourceNames,source)&&(manual||source!=="BULK"&&["preview","commit"].includes(cmd.op)),"Select a supported import.");
    requireValid(manual?canEdit(r):canImport(r,source),"Access denied.");
    requireValid(Array.isArray(cmd.rows)&&cmd.rows.length>0&&(cmd.op==="manual"||!manual||cmd.rows.length===1),"Check input rows.");
    requireValid(cmd.rows.length<=limits.rows,rowLimitMessage);
    log.total=cmd.rows.length;
    const rows=cmd.rows.map(({line,fields:values,cells})=>{
      requireValid(Number.isInteger(line)&&line>0&&values&&typeof values==="object","Check input row.");
      const raw:Fields={};
      for(const k of Object.keys(fields[source]))if(values[k]!==undefined){
        const v=values[k];
        raw[k]=clean(k==="address"&&typeof v==="string"?v.replace(/[\r\n\t]+/g," "):v);
      }
      return {line,cells,fields:normalized(source,raw)};
    });
    if(manual){
      recordEntries(s,rows,log,now,cmd.op,r,history);
      if(cmd.op!=="note"){
        const changed=new Set(rows.map(row=>row.fields.trip));
        const queried=new Set(Object.values(s.rows).filter(e=>e.source==="IMP-06"&&!e.error&&
          e.fields.branch===s.settings.branch&&changed.has(e.fields.trip)).map(e=>e.fields.trip));
        if(queried.size)verify(s,j=>queried.has(j.trip));
      }
    }else{
      if(source==="IMP-06"&&r.role==="Operations")requireValid(r.update,"Update permission required.");
      let importRows=rows;
      if(source==="IMP-06"&&["Admin","Billing","Operations"].includes(r.role)){
        const plan=planErpEntries(s,rows,history,f=>validateErp(f,now)||
          validate({trip:f.trip,code:f.code,cns:f.cns,created:f.created,time:f.time},now));
        proposals=plan.proposals;
        log.filled=plan.entries.length;
        log.held=proposals.length-log.filled;
        if(log.held)log.status="Review";
        if(log.filled){
          const details=plan.entries.map(({line,fields:{trip,code,cns,created,time}})=>({line,fields:{trip,code,cns,created,time}}));
          recordEntries(s,details,log,now,"erp",r,history);
          log.reason="Recorded "+log.filled+" pending CNS entries from ERP Query Details.";
        }
        log.ignored+=plan.held.size;
        importRows=rows.filter(row=>!plan.held.has(row));
      }
      const affected=ingest(s,cmd,source,importRows,log,r,now);
      if(source==="IMP-06"){
        if(log.filled||importRows.length>log.rejected&&(!log.duplicate||log.updated||log.inserted))verify(s,j=>!!j.cns&&!!j.created);
        for(const proposal of proposals??[]){
          if(!proposal.reason)proposal.differences=s.jobs[businessKey(proposal.trip,proposal.code)].differences?.map(d=>d.field)??[];
        }
      }else if(affected.size){
        const include=(trip:string,origin:string)=>affected.has(businessKey(trip,origin));
        prepare(s,at,history,undefined,source==="IMP-05",include);
        if(Object.values(s.rows).some(e=>e.source==="IMP-06"))verify(s,j=>include(j.trip,j.origin));
      }
    }
  }
  if(cmd.op==="verify"||source==="IMP-06"){
    const active=Object.values(s.jobs).filter(j=>j.active);
    log.matched=active.filter(j=>j.erp==="Matched").length;
    log.unmatched=active.filter(mismatch).length;
    if(cmd.op==="verify")log.total=active.length;
  }
  if(log.errors.length)log.status="Review";
  const changes:Change[]=[];
  function diff(entity:string,key:string,before:unknown,after:unknown){
    if(JSON.stringify(before)!==JSON.stringify(after))changes.push({entity,key,before:before??null,after});
  }
  for(const [key,value] of Object.entries(s.work||{}))diff("dispatch",key,state.work?.[key],value);
  diff("settings","master",state.settings,s.settings);
  // Release the unique CNS number on the old key before writing its mapped key
  // in the same transaction, regardless of the database's JSON key ordering.
  const keys=Object.keys(s.jobs);
  const releases=(key:string)=>!!state.jobs[key]?.cns&&!s.jobs[key].cns;
  for(const key of keys)if(releases(key))diff("job",key,state.jobs[key],s.jobs[key]);
  for(const key of keys)if(!releases(key))diff("job",key,state.jobs[key],s.jobs[key]);
  for(const key of Object.keys(s.rows))diff("source",key,state.rows[key],s.rows[key]);
  s.version++;
  s.logs.unshift(log);
  return {state:s,log,changes,proposals};
}



