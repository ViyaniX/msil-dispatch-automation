import {dateOnly,dateValid,fields,mapping,norm,type Evidence,type State} from "./cns-model.ts";
import {monthlyHeaders} from "./dispatch-history.ts";
import {isMonthly} from "./monthly.ts";
import type {Sheet} from "./cns-reports.ts";

export type DispatchField={key:string;label:string};
export type DispatchSupplement={key:string;value:string;actor:string;at:string;reason:string};
export type DispatchEntry={key:string;source:"IMP-01"|"IMP-02";month:string;dispatch:string;file:string;line:number;values:Record<string,string>;missing:string[];supplement:DispatchSupplement[]};
export const requiredDispatchFields=["TRIPNO","VINNUMBER","REGNNO","LOADNO","INVOICEDATE","DEALERNAME","DESTINATIONCITY"] as const;
export function dispatchMissingQuality(row:Pick<DispatchEntry,"missing">){
  const critical=row.missing.filter(key=>requiredDispatchFields.some(required=>required===key));
  return {critical,optional:row.missing.filter(key=>!critical.includes(key))};
}
const standard=monthlyHeaders.map(label=>({key:norm(label),label}));
const blocked=(header:string)=>/CNS|CONSIGNMENTNOTE|ERP|BILLING|BILLSTATUS|ELIGIB|RECONCIL|CNSSTATUS/.test(norm(header));
const aliases:Record<string,string>={SLNO:"SNO",VIN:"VINNUMBER",VINNO:"VINNUMBER",TRIPNUMBER:"TRIPNO",CARRIERNO:"REGNNO",CARRIERNUMBER:"REGNNO",VEHICLENO:"REGNNO",INVOICEDTAE:"INVOICEDATE",INVOICENUMBER:"INVOICENO"};
const normalizedKey=(header:string)=>aliases[norm(header)]||norm(header);
function rawColumns(e:Evidence){
  const seen=new Map<string,number>();
  return (e.raw?.headers||[]).flatMap((label,i)=>{
    const base=normalizedKey(label);
    if(!base||blocked(label))return [];
    const n=(seen.get(base)||0)+1;seen.set(base,n);
    return [{key:base+(n>1?"#"+n:""),label:label.trim()+(n>1?" ("+n+")":""),value:e.raw?.values[i]||""}];
  });
}
export function dispatchColumns(state:Pick<State,"rows">){
  const columns=new Map(standard.map(c=>[c.key,c]));
  for(const e of Object.values(state.rows))if(isMonthly(e.source)&&!e.meta?.removed&&!e.error){
    for(const c of rawColumns(e))if(!columns.has(c.key))columns.set(c.key,{key:c.key,label:c.label});
  }
  return [...columns.values()];
}
export function dispatchValues(e:Evidence){
  const values:Record<string,string>=Object.create(null);
  for(const c of rawColumns(e))values[c.key]=c.value;
  // Legacy imports may not have raw payloads. Recover only recognized monthly
  // fields from their own evidence, never from requirements, ERP or TVPFret.
  const headers=monthlyHeaders;
  const mapped=mapping(e.source,headers);
  for(const [field,i] of Object.entries(mapped)){
    if(i<0||blocked(fields[e.source][field]))continue;
    const key=normalizedKey(headers[i]);
    if(!values[key]?.trim()&&e.fields[field])values[key]=e.fields[field];
  }
  for(const entry of e.dispatchSupplement||[])if(!values[entry.key]?.trim()&&!blocked(entry.key))values[entry.key]=entry.value;
  return values;
}
export function monthlyPeriod(e:Evidence){
  const dispatch=dateOnly(e.fields.dispatch||e.meta?.recordedDispatch||"");
  const invoice=dateOnly(e.fields.invoice||"");
  return {dispatch:dateValid(dispatch)?dispatch:"",month:dateValid(dispatch)?dispatch.slice(0,7):dateValid(invoice)?invoice.slice(0,7):/^20\d\d-(0[1-9]|1[0-2])$/.test(e.meta?.period||"")?e.meta!.period:""};
}
export const historicalPeriod=(month:string)=>month>="2026-04"&&month<="2026-11";
export function monthlyRegister(state:Pick<State,"rows">,columns=dispatchColumns(state)):DispatchEntry[]{
  const seen=new Set<string>();
  return Object.entries(state.rows).flatMap(([key,e])=>{
    if(!isMonthly(e.source)||e.meta?.removed||e.error)return [];
    const values=dispatchValues(e),{month,dispatch}=monthlyPeriod(e);
    // Preserve historical rows; deduplicate only current monthly import evidence with complete identities.
    if(month>="2026-12"&&values.TRIPNO?.trim()&&values.VINNUMBER?.trim()){
      const identity=JSON.stringify([e.source,values.TRIPNO.trim(),values.VINNUMBER.trim().toUpperCase()]);
      if(seen.has(identity))return [];
      seen.add(identity);
    }
    return [{key,source:e.source as DispatchEntry["source"],month,dispatch,file:e.file,line:e.line,values,
      missing:columns.filter(c=>c.key!=="SNO"&&!values[c.key]?.trim()).map(c=>c.key),supplement:e.dispatchSupplement||[]}];
  });
}
export function monthlyDispatchSheets(rows:DispatchEntry[],columns:DispatchField[]):Sheet[]{
  return (["IMP-01","IMP-02"] as const).map(source=>({name:source==="IMP-01"?"Primary":"Secondary",raw:true,
    header:columns.map(c=>c.label),rows:rows.filter(r=>r.source===source).map((r,i)=>columns.map(c=>c.key==="SNO"?r.values[c.key]||String(i+1):r.values[c.key]||""))}));
}

