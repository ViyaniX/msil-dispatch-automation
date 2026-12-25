import {businessKey,dateValid,type State} from "./cns-model.ts";
import {fiscal,fyName,periodOf,register,validVin,type RecordRow} from "./monthly.ts";
import {archiveKey,cnsIndex,sameCns} from "./dispatch-cns.ts";
import type {Historical} from "./dispatch-history.ts";

export type ArchiveRow=Pick<Historical,"source"|"line"|"trip"|"vin"|"invoice"|"dispatch"|"vehicle"|"load"|"group"|"dealer"|"city"|"engine"|"model"|"consignee"|"consigner"|"remarks"|"delivery"|"freight"|"cns"|"created">&{
  basis:string;pendingDate:string;review:boolean
};
export const archived=(r:RecordRow)=>r.key.startsWith("archive:");
const identity=(r:RecordRow)=>businessKey(r.cluster,r.vin);
const tripKey=(r:RecordRow)=>businessKey(r.cluster,r.trip);
function assignMonth(row:RecordRow,date:string){
  row.month=periodOf(date)||row.month;
  row.fy=fyName(fiscal(row.month));
}
function flag(r:RecordRow){
  Object.assign(r,{review:"Review",conflict:true,actual:0,confirmed:false,confirmation:"Review",billing:"Pending"});
}

// The archive is a read-only projection. Never add it to the mutable CNS state.
export function dispatchData(state:State,archive:ArchiveRow[],today:string){
  const live=register(state);
  const trips=new Set(live.map(tripKey));
  const byVin=new Map<string,RecordRow[]>();
  const byArchive=new Map<string,RecordRow>();
  const rows:State["rows"]={};
  const source=new Map<string,ArchiveRow>();
  for(const r of live){
    if(r.e.meta?.archiveRef)byArchive.set(r.e.meta.archiveRef,r);
    if(!r.dispatch){
      const job=r.linked.find(j=>j.code!=="1069");
      const date=job?.secondaryInfo?.sourceDate||job?.dispatch;
      // Legacy TVP records can have an invoice months before the secondary load.
      // The load helps locate an outstanding trip but is never a gate-out date.
      if(date&&dateValid(date)){
        assignMonth(r,date);
        r.status="Awaiting load exit";
      }else if(r.period)assignMonth(r,r.period+"-01");
    }
    if(!r.missing&&!r.e.meta?.hold){
      const k=identity(r);
      byVin.set(k,[...byVin.get(k)||[],r]);
    }
  }
  const decisions=cnsIndex(state);
  for(const a of archive){
    const key=archiveKey(a);
    if(source.has(key))throw new Error("Ambiguous historical row. Check the original worksheet line.");
    source.set(key,a);
    rows[key]={source:a.source==="BID"?"IMP-01":"IMP-02",line:a.line,at:"",file:a.line?"Dispatch workbook":"TVPFret",
      fields:{vin:a.vin,trip:a.trip,invoice:a.invoice,dispatch:a.dispatch,load:a.load,vehicle:a.vehicle,group:a.group,
        dealer:a.dealer,city:a.city,model:a.model,engine:a.engine,consignor:a.consigner,consignee:a.consignee,
        remarks:a.remarks,secondaryFreight:a.freight||"",delivery:a.delivery||""}};
  }
  const history=register({...state,rows,jobs:{},work:{}});
  const result=[...live];
  const seen=new Set<string>();
  for(const r of history){
    const a=source.get(r.key)!;
    if(!a.line&&trips.has(tripKey(r)))continue;
    // register() suggests invoice dates for new BID imports. Only carry dates
    // actually present in historical evidence into this read-only projection.
    r.dispatch=a.dispatch||"";
    if(a.pendingDate&&!r.dispatch)assignMonth(r,a.pendingDate);
    const decision=decisions.get(r.key);
    const effective=decision&&sameCns(decision.original,a)?decision.current:a;
    r.cns=effective.cns||"";r.created=effective.created||"";r.issued=!!(r.cns&&r.created);
    r.cnsStatus=r.issued?"Recorded":"Pending";
    r.batch=a.line?"Historical":"TVPFret only";
    r.status=a.basis;
    // Dated workbook rows are not individual operator confirmations.
    if(a.basis!=="Load exit"){
      r.confirmed=false;r.actual=0;r.confirmation=r.dispatch?"Recorded":"Pending";
    }
    if(a.review||r.missing||r.dispatch&&a.basis==="Load exit"&&!r.confirmed)flag(r);
    const matches=byVin.get(identity(r))||[];
    const current=byArchive.get(r.key)??(matches.length===1&&matches[0].trip===r.trip&&r.trip?matches[0]:undefined);
    if(current&&!seen.has(current.key)){
      seen.add(current.key);
      if(r.dispatch&&!current.confirmed&&!current.e.meta?.manual&&!current.e.meta?.hold){
        current.dispatch=r.dispatch;assignMonth(current,r.dispatch);
        current.status=r.status;current.confirmation=r.confirmation;
        current.confirmed=r.confirmed;current.actual=r.actual;
      }
      if(!current.cns&&(r.cns||r.created)){current.cns=r.cns;current.created=r.created;current.cnsStatus=r.cnsStatus;}
      if(r.dispatch&&current.dispatch!==r.dispatch||a.review||r.cns&&current.cns!==r.cns)flag(current);
      continue;
    }
    result.push(r);
  }
  const vins=new Map<string,RecordRow>();
  for(const r of result){
    if(!validVin(r.vin))continue;
    const prior=vins.get(r.vin);
    if(prior){flag(prior);flag(r);}
    vins.set(r.vin,r);
  }
  return result.filter(r=>{
    const job=r.linked.find(j=>j.code!=="1069");
    const date=r.dispatch||source.get(r.key)?.pendingDate||job?.secondaryInfo?.sourceDate||job?.dispatch||r.invoice;
    return r.month<=today.slice(0,7)&&(!dateValid(date)||date<=today);
  });
}
