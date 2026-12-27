// Local operations ledger. No CNS job or imported evidence is changed here.
import type {State,Job} from "./cns-model.ts";
import type {RecordRow} from "./monthly.ts";
import type {ArchiveRow} from "./dispatch-data.ts";

export type Origin="BID"|"TVPB";
export const fleetStatuses=["Unknown","Available","On trip","Maintenance","Off duty","Retired"] as const;
export type FleetStatus=typeof fleetStatuses[number];
export type PaymentStatus="Pending"|"Partial"|"Received";
export type FleetInput={kind:"opsFleet";vehicle:string;home:Origin;status:FleetStatus;capacity:number|null;note:string};
export type TargetInput={kind:"opsTarget";day:string;origin:Origin;target:number;reference:string};
export type DeliveryInput={kind:"opsDelivery";origin:Origin;trip:string;expected:string;actual:string;pod:string;note:string};
export type PaymentInput={kind:"opsPayment";trip:string;code:string;cns:string;status:PaymentStatus;amountPaise:number;paid:string;reference:string};
export type OperationsInput=FleetInput|TargetInput|DeliveryInput|PaymentInput;
type Stamp={id:string;actor:string;at:string;version:number};
export type OperationsEntry=OperationsInput&Stamp;
export type FleetEntry=FleetInput&Stamp;
export type TargetEntry=TargetInput&Stamp;
export type DeliveryEntry=DeliveryInput&Stamp;
export type PaymentEntry=PaymentInput&Stamp;
export const dateOk=(v:string)=>typeof v==="string"&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export const carrierKey=(v:string)=>v.trim().toUpperCase().replace(/[\s-]+/g,"");
export const tripKey=(origin:string,trip:string)=>JSON.stringify([origin,trip.trim().toUpperCase()]);
export const opsKey=(kind:string,...parts:string[])=>"ops:"+JSON.stringify([kind,...parts]);
export const fleetKey=(vehicle:string)=>opsKey("fleet",carrierKey(vehicle));
export const targetKey=(origin:string,day:string)=>opsKey("target",origin,day);
export const deliveryKey=(origin:string,trip:string)=>opsKey("delivery",origin,trip.trim().toUpperCase());
export const paymentKey=(trip:string,code:string,cns:string)=>opsKey("payment",trip.trim().toUpperCase(),code.trim().toUpperCase(),cns.trim().toUpperCase());
export const daysBetween=(from:string,to:string)=>Math.round((Date.parse(to)-Date.parse(from))/86400000);
export const localDay=(now:number)=>new Date(now+19800000).toISOString().slice(0,10);
export class OperationsError extends Error{}
function check(ok:unknown,message:string):asserts ok{if(!ok)throw new OperationsError(message);}
function text(value:unknown,max=250){check(typeof value==="string"&&value.length<=max&&!/[\p{Cc}]/u.test(value),"Invalid text or field length.");return value.trim();}
function origin(value:unknown):Origin{check(value==="BID"||value==="TVPB","Select BID or TVPB.");return value;}
function day(value:unknown,today:string,future=false,optional=false){
  const v=text(value,10);
  check(optional&&!v||dateOk(v)&&(future||v<=today),"Enter a valid date"+(future?".":" no later than today."));
  return v;
}
function identifier(value:unknown){const v=text(value,90).toUpperCase();check(/^[A-Z0-9][A-Z0-9 ._/-]{0,89}$/.test(v),"Invalid identifier.");return v;}
export function canManageOperations(rights:{role:string;update:boolean}){
  return rights.role==="Admin"||rights.role==="Operations"&&rights.update;
}
export function saveOperations(state:State,input:OperationsInput|undefined,rights:{role:string;update:boolean;actor:string},now:number,archive:readonly ArchiveRow[]=[]):OperationsEntry{
  check(state.organization==="Local TLI"&&canManageOperations(rights),"Access denied.");
  check(input&&typeof input==="object","Select an operations record.");
  const today=localDay(now);
  let record:OperationsInput,key:string;
  switch(input.kind){
    case "opsFleet":{
      const vehicle=carrierKey(identifier(input.vehicle));
      check(/^[A-Z0-9]{3,20}$/.test(vehicle),"Enter a valid carrier registration.");
      check(fleetStatuses.includes(input.status),"Select a fleet status.");
      check(input.capacity===null||Number.isSafeInteger(input.capacity)&&input.capacity>0&&input.capacity<=100,"Capacity must be a positive whole CBU count, or blank.");
      record={kind:input.kind,vehicle,home:origin(input.home),status:input.status,capacity:input.capacity,note:text(input.note)};
      key=fleetKey(vehicle);break;
    }
    case "opsTarget":{
      const o=origin(input.origin),d=day(input.day,today,true);
      check(Number.isSafeInteger(input.target)&&input.target>=0&&input.target<=100000,"Target must be a nonnegative whole CBU count.");
      const reference=text(input.reference,150);check(reference,"Enter the approved internal plan reference.");
      record={kind:input.kind,origin:o,day:d,target:input.target,reference};
      key=targetKey(o,d);break;
    }
    case "opsDelivery":{
      const o=origin(input.origin),trip=identifier(input.trip);
      const matching=Object.values(state.rows).filter(e=>e.source===(o==="BID"?"IMP-01":"IMP-02")&&!e.meta?.removed&&e.fields.trip?.trim().toUpperCase()===trip);
      const archived=archive.filter(a=>a.source===o&&a.trip?.trim().toUpperCase()===trip);
      const known=matching.length||archived.length;
      check(known,"The trip must exist in the selected dispatch origin.");
      const expected=day(input.expected,today,true,true),actual=day(input.actual,today,false,true),pod=day(input.pod,today,false,true);
      check(!actual||!pod||pod>=actual,"POD received date cannot precede actual delivery.");
      const dispatchDates=new Set([...matching.filter(e=>e.meta?.confirmed&&!e.meta.hold).map(e=>e.fields.dispatch||e.meta?.recordedDispatch||""),...archived.filter(a=>a.basis==="Load exit").map(a=>a.dispatch)].filter(dateOk));
      if(dispatchDates.size===1){
        const dispatch=[...dispatchDates][0];
        check((!actual||actual>=dispatch)&&(!pod||pod>=dispatch),"Delivery or POD cannot precede confirmed dispatch.");
      }
      record={kind:input.kind,origin:o,trip,expected,actual,pod,note:text(input.note)};
      key=deliveryKey(o,trip);break;
    }
    case "opsPayment":{
      check(rights.role==="Admin","Access denied.");
      const trip=identifier(input.trip),code=identifier(input.code),cns=identifier(input.cns);
      const job=Object.values(state.jobs).find(j=>j.active&&j.trip.toUpperCase()===trip&&j.code.toUpperCase()===code&&j.cns.toUpperCase()===cns);
      check(job&&job.created&&job.erp==="Matched","Payment belongs to a current ERP-matched CNS.");
      check(["Pending","Partial","Received"].includes(input.status),"Select payment status.");
      const paid=day(input.paid,today,false,true),reference=text(input.reference,150);
      check(Number.isSafeInteger(input.amountPaise)&&input.amountPaise>=0&&input.amountPaise<=1e12,"Invalid recorded payment amount.");
      check(input.status==="Pending"?input.amountPaise===0&&!paid:input.amountPaise>0&&!!paid&&!!reference,"Enter amount, receipt date and reference for a received or partial payment; pending must have no receipt.");
      record={kind:input.kind,trip,code,cns,status:input.status,amountPaise:input.amountPaise,paid,reference};
      key=paymentKey(trip,code,cns);break;
    }
    default:throw new OperationsError("Unknown operations record.");
  }
  const entry:OperationsEntry={...record,id:key,actor:rights.actor,at:new Date(now).toISOString(),version:state.version+1};
  (state.work??={})[key]=entry;
  return entry;
}

export function operationsEntries(state:State){
  const entries=Object.values(state.work||{});
  return {
    fleet:entries.filter((v):v is FleetEntry=>v.kind==="opsFleet"),
    targets:entries.filter((v):v is TargetEntry=>v.kind==="opsTarget"),
    deliveries:entries.filter((v):v is DeliveryEntry=>v.kind==="opsDelivery"),
    payments:entries.filter((v):v is PaymentEntry=>v.kind==="opsPayment"),
  };
}

export type TripMovement={key:string;origin:Origin;trip:string;loads:string[];carriers:string[];destinations:string[];vins:string[];dispatch:string;expectedSource:string;confirmed:number;review:boolean};
export function projectTrips(rows:readonly RecordRow[]):TripMovement[]{
  const groups=new Map<string,{origin:Origin;trip:string;loads:Set<string>;carriers:Set<string>;destinations:Set<string>;vins:Set<string>;dates:Set<string>;due:Set<string>;confirmed:number;review:boolean}>();
  for(const r of rows){
    if(!r.trip||r.cluster!=="BID"&&r.cluster!=="TVPB")continue;
    const key=tripKey(r.cluster,r.trip);
    let item=groups.get(key);
    if(!item){item={origin:r.cluster,trip:r.trip,loads:new Set(),carriers:new Set(),destinations:new Set(),vins:new Set(),dates:new Set(),due:new Set(),confirmed:0,review:false};groups.set(key,item);}
    if(r.load)item.loads.add(r.load);
    if(r.vin)item.vins.add(r.vin);
    if(r.vehicle)item.carriers.add(carrierKey(r.vehicle));
    // Destination is the physical destination (not the later 1069 movement).
    const destination=r.subtype==="Stockyard"?r.group:[r.dealer,r.city].filter(Boolean).join(" / ");
    if(destination)item.destinations.add(destination);
    if(dateOk(r.dispatch))item.dates.add(r.dispatch);
    if(dateOk(r.delivery))item.due.add(r.delivery);
    if(r.confirmed)item.confirmed++;
    item.review||=r.conflict;
  }
  return [...groups].map(([key,r])=>({key,origin:r.origin,trip:r.trip,loads:[...r.loads],carriers:[...r.carriers],destinations:[...r.destinations],vins:[...r.vins],
    dispatch:r.dates.size===1?[...r.dates][0]:"",expectedSource:r.due.size===1?[...r.due][0]:"",confirmed:r.confirmed,
    review:r.review||r.loads.size>1||r.carriers.size>1||r.destinations.size>1||r.dates.size>1||r.due.size>1}));
}
export function deliveryStatus(entry:Pick<DeliveryInput,"expected"|"actual"|"pod">|undefined,today:string,review=false){
  const expected=entry?.expected||"",actual=entry?.actual||"",pod=entry?.pod||"";
  const validActual=dateOk(actual)&&actual<=today;
  const validPod=dateOk(pod)&&pod<=today;
  const comparable=!review&&validActual&&dateOk(expected);
  const age=validActual&&!validPod?daysBetween(actual,today):null;
  return {comparable,onTime:comparable&&actual<=expected,
    status:review?"Review movement":!dateOk(expected)?"Due date not recorded":validActual?(actual<=expected?"On time":"Late delivered"):expected<today?"Overdue · delivery unrecorded":"Delivery unrecorded",
    podStatus:review?"Review movement":validPod?"Received":validActual?"POD not recorded":"Delivery date unknown",
    age,over30:age!==null&&age>30&&!review};
}

export function targetReport(rows:readonly RecordRow[],targets:readonly TargetEntry[],from:string,to:string,originFilter:string){
  const daily=new Map<string,number>();
  for(const r of rows)if(r.confirmed&&dateOk(r.dispatch)&&r.dispatch>=from&&r.dispatch<=to&&(!originFilter||r.cluster===originFilter)){
    const key=targetKey(r.cluster,r.dispatch);daily.set(key,(daily.get(key)||0)+1);
  }
  const planned=targets.filter(t=>t.day>=from&&t.day<=to&&(!originFilter||t.origin===originFilter));
  const planTotal=planned.reduce((a,t)=>a+t.target,0),comparable=planned.reduce((a,t)=>a+(daily.get(targetKey(t.origin,t.day))||0),0);
  const actual=[...daily.values()].reduce((a,n)=>a+n,0);
  return {actual,planTotal,comparable,configured:planned.length,variance:planned.length?comparable-planTotal:null,attainment:planTotal?comparable*100/planTotal:null,daily};
}
export const isMatched=(job:Job)=>job.active&&!!job.cns&&!!job.created&&job.erp==="Matched";
