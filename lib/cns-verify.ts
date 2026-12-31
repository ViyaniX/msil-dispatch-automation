import {cnsInvoice,billFlagStatus,expectedConsignor,id,businessKey,challanMovement,norm,type Difference,type Fields,type Input,type Job,type State} from "./cns-model.ts";
import {groupBy,status} from "./cns-engine.ts";
import type {DispatchRecord} from "./types.ts";

export const queryKey=(f:Fields)=>JSON.stringify([f.branch,f.trip,f.code,norm(f.consignor),norm(f.consignee),norm(f.address),f.invoice,
  f.cns,f.created,f.quantity,norm(f.vehicle),id(f.bill)]);

function movementDifferences(j:Job,f:Fields,groupQuantity?:number){
  const differences:Difference[]=[];
  const compare=(field:string,system:string,erp:string,equal=system===erp)=>{
    if(!system||!erp||!equal)differences.push({field:field+" Mismatch",system,erp:erp||""});
  };
  const carrier=challanMovement(j).vehicle,consignor=expectedConsignor(j);
  compare("CBU Quantity",String(j.quantity),f.quantity,Number(f.quantity)===j.quantity||Number(f.quantity)===groupQuantity);
  compare("Carrier Number",carrier,f.vehicle,!!norm(carrier)&&norm(carrier)===norm(f.vehicle));
  compare("ERP Customer Code",j.code,f.code);
  if(!j.code||j.code!==f.code||!norm(f.consignor))
    compare("Consignor Name",consignor,f.consignor,!!norm(consignor)&&norm(consignor)===norm(f.consignor));
  compare("Consignee Name",j.consignee,f.consignee,!!norm(j.consignee)&&norm(j.consignee)===norm(f.consignee));
  compare("Consignee Address",j.address,f.address,!!norm(j.address)&&norm(j.address)===norm(f.address));
  compare("Invoice Date",cnsInvoice(j),f.invoice);
  return differences;
}

export type ErpProposal={line:number;trip:string;code:string;cns:string;created:string;reason:string;differences:string[]};

// Only the current upload may supply new CNS details. Stored evidence can
// rule out a match, but cannot silently fill another trip during a replay.
export function planErpEntries(s:State,rows:Input[],history:DispatchRecord[],validate:(f:Fields)=>string){
  const jobs=Object.values(s.jobs);
  const pending=jobs.filter(j=>j.active&&!j.cns&&!j.created);
  const trips=new Set(pending.map(j=>j.trip));
  const dispatch=groupBy(history.filter(r=>r.CNS_Number),r=>id(String(r.CNS_Number)));
  const branch=s.settings.branch;
  const incoming=rows.filter(r=>r.fields.branch===branch);
  const key=(f:Fields)=>businessKey(f.trip,f.code);
  const byMovement=groupBy(incoming.filter(r=>trips.has(r.fields.trip)),r=>key(r.fields));
  const stored=Object.values(s.rows).filter(e=>e.source==="IMP-06"&&!e.error&&e.fields.branch===branch);
  const previous=groupBy(stored,e=>key(e.fields));
  const proposals:ErpProposal[]=[],entries:Input[]=[];
  const held=new Set<Input>();
  for(const [k,group] of byMovement){
    const j=s.jobs[k];
    if(j?.active&&(j.cns||j.created))continue;
    const {fields:f,line}=group[0];
    let reason="";
    if(!j?.active||!j.code)reason="Check the customer code and movement mapping";
    else if(group.some(r=>queryKey(r.fields)!==queryKey(f)||r.fields.time!==f.time))
      reason="Multiple ERP candidates for this trip and customer";
    else if((previous.get(k)??[]).some(r=>r.fields.cns!==f.cns))
      reason="A previous ERP import shows a different CNS number";
    else if((dispatch.get(f.cns)??[]).some(r=>id(String(r["Trip No"]))!==j.trip||r.cluster!==j.origin))
      reason="CNS number already recorded on another historical dispatch";
    else reason=validate(f);
    // Populate differences after verification sees the complete set of trips.
    proposals.push({line,trip:f.trip,code:f.code||"",cns:f.cns||"",created:f.created||"",reason,differences:[]});
    if(reason){
      // Preserve normal reconciliation of alternative numbers for a saved
      // sibling, but never retain a rejected pending leg as its evidence.
      if(j?.active)for(const row of group)held.add(row);
    }else entries.push(group[0]);
  }
  return {proposals,entries,held};
}

export function verify(s:State,include?:(job:Job)=>boolean){
  const jobs=Object.values(s.jobs).filter(j=>j.active);
  const trips=groupBy(jobs,j=>j.trip);
  const evidence=Object.values(s.rows).filter(e=>e.source==="IMP-06"&&!e.error)
    .map(e=>e.fields).filter(f=>f.branch===s.settings.branch&&trips.has(f.trip));
  // Only collapse rows equivalent on every reconciliation field.
  const records=[...new Map(evidence.map(f=>[queryKey(f),f])).values()];
  const byTrip=groupBy(records,f=>f.trip);
  const numbers=groupBy(records,f=>f.cns);
  const owners=groupBy(jobs.filter(j=>j.cns),j=>j.cns);
  // A selective recheck can change the count or membership of a shared CNS.
  const selected=include?new Set(jobs.filter(include).map(j=>j.trip)):undefined;
  const related=new Set<string>();
  const shared=new Set<string>(),groupQuantities=new Map<string,number>();
  for(const [number,rows] of numbers){
    if(rows.length<2)continue;
    if(selected&&rows.some(f=>selected.has(f.trip)))related.add(number);
    // Validate the ERP names against one another, independently of local aliases.
    const name=norm(rows[0].consignor);
    if(!name||rows.some(f=>norm(f.consignor)!==name)||new Set(rows.map(f=>f.trip)).size!==rows.length)continue;
    const keys=new Set(rows.map(f=>businessKey(f.trip,f.code)));
    if(owners.get(number)?.some(j=>!keys.has(businessKey(j.trip,j.code))))continue;
    shared.add(number);
    // Some reports repeat the entire consignment's package count on every trip.
    const quantity=Number(rows[0].quantity);
    if(!Number.isSafeInteger(quantity)||quantity<=0||rows.some(f=>Number(f.quantity)!==quantity))continue;
    let total=0;
    for(const key of keys){
      const j=s.jobs[key];
      if(!j?.active||j.cns!==number||j.quantity<=0){total=0;break;}
      total+=j.quantity;
    }
    if(total===quantity)groupQuantities.set(number,total);
  }
  for(const j of jobs){
    if(include&&!include(j)&&!related.has(j.cns))continue;
    const errors:Difference[]=[];
    const add=(field:string,system:string,erp:string)=>errors.push({field,system,erp});
    const candidates=byTrip.get(j.trip)??[];
    // 1070 and 1069 can share a trip. Reserve each saved number for its own leg.
    const siblings=trips.get(j.trip)!;
    const sameNumber=candidates.filter(f=>j.cns&&j.cns===f.cns);
    const exact=j.erpIssued&&sameNumber.some(f=>f.code===j.code)?sameNumber.filter(f=>f.code===j.code):sameNumber;
    const list=exact.length?exact:candidates.filter(f=>!siblings.some(other=>other!==j&&other.cns===f.cns));
    const numbersText=list.map(f=>f.cns).join(", ");
    j.bill="";
    j.status=status(j);
    if(!j.cns||!j.created){
      j.erp="Manual Update Pending";
      if(list.length)add("Manual Update Pending","",numbersText);
    }else if(!list.length){
      j.erp="Not Found in ERP";
      add("CNS Not Found in ERP",s.settings.branch+" · "+j.trip+" · "+j.cns,"");
    }else if(list.length>1||(!exact.length&&siblings.filter(job=>job.cns&&!candidates.some(f=>f.cns===job.cns)).length>1)){
      j.erp="Ambiguous Match";
      add("Ambiguous Matching Records",j.cns,numbersText);
      add("ERP CNS Dates",j.created,list.map(f=>f.created).join(", "));
    }else{
      const f:Fields=list[0];
      const duplicate=!shared.has(f.cns)&&(numbers.get(f.cns)!.length>1||owners.get(f.cns)?.some(owner=>owner!==j));
      if(duplicate)add("Duplicate CNS Number",j.cns,f.cns);
      const compare=(name:string,a:string,b:string,equal=a===b)=>{
        if(!a||!b||!equal)add(name+" Mismatch",a,b||"");
      };
      compare("CNS Number",j.cns,f.cns);
      compare("CNS Date",j.created,f.created);
      errors.push(...movementDifferences(j,f,groupQuantities.get(f.cns)));
      if(!billFlagStatus(f.bill,s.settings))add("Bill Flag Mismatch","Recognized billing status",f.bill||"");
      j.erp=duplicate?"Ambiguous Match":errors.length?"Mismatch Found":"Matched";
      if(!duplicate&&j.cns===f.cns)j.bill=f.bill||"";
    }
    if(j.reviews){
      const exactEntry=list.length===1&&list[0].code===j.code&&list[0].cns===j.cns;
      j.reviews=j.reviews.filter(r=>exactEntry&&r.branch===s.settings.branch&&r.code===j.code&&r.cns===j.cns&&
        errors.some(d=>d.field===r.field&&d.erp===r.erp&&d.system===r.system));
    }
    j.differences=errors.filter(d=>!j.reviews?.some(r=>r.decision==="Approve"&&r.field===d.field));
    if(j.erp==="Mismatch Found"&&!j.differences.length)j.erp="Matched";
    j.erpError=j.differences.map(e=>e.field).join(", ");
  }
}

