import type {ExitBatch} from "./history-exit.ts";
import type {FreightBatch} from "./history-freight.ts";
import {dateOnly,dateValid,id,norm,type State} from "./cns-model.ts";
import {readPortalFile,dataRows} from "./msil-file.ts";
import {mapping} from "./cns-model.ts";

export type Movement="BID"|"TVPB";
export const movements={BID:"Primary · BID",TVPB:"Secondary · TVPB → Dealer"};
export const columns=["vin","trip","load","vehicle","invoice","engine","dealer","city","model","group"] as const;
export const monthlyHeaders=["S.No","Dealer","For","Dealer Name","Load No","Trip No","Regn No","Invoice Date",
  "Destination City","ROUTE","Exclusive Group","MODE","DATE OF DELIVERY AS PER TT","DATE OF DELIVERY AS PER TAT",
  "TRIP FREIGHT","DUIC NO","GR Number","Engine No","VIN Number","Sales Model","Production Model","INVOICE NO."];
export type Monthly=Record<typeof columns[number],string>&{line:number;details?:string[];reportedDispatch?:string};
export type Historical=Monthly&{source:Movement;dispatch:string;month:string;year:string;created:string;cns:string;freight?:string;
  merged:Record<string,number>;formula:string[];errors:string[];consigner:string;consignee:string;remarks:string;delivery?:string;count?:string};
export type HistoryFile={file:string;id?:number;header?:number;grid?:string[][]};
export type Batch=HistoryFile&{source:Movement;rows:Monthly[]};
export type Snapshot={file:string;rows:Historical[];batches:Batch[];freight?:FreightBatch[];exits?:ExitBatch[]};
export type Candidate=Monthly&{source:Movement;file:string;live?:boolean};
export type Result={record:Historical;status:"Matched"|"Review"|"Waiting";reason:string;matches:Candidate[]};
export const inPeriod=(d:string)=>dateValid(d)&&d>="2026-03-01"&&d<"2026-12-01";

export async function readMonthly(file:File,source:Movement):Promise<Batch>{
  return monthlyReport(await readPortalFile(file),file.name,source);
}
export function monthlyReport(grid:string[][],file:string,source:Movement):Batch{
  const key=source==="BID"?"IMP-01":"IMP-02";
  const index=grid.slice(0,25).findIndex(row=>{
    const map=mapping(key,row);
    return ["trip","vin","vehicle","invoice","load"].every(k=>map[k]>=0);
  });
  if(index<0)throw new Error("Choose Monthly Trip Details with Trip No, VIN Number, Regn No, Invoice Date and Load No.");
  const headers=grid[index].map(norm);
  const positions=monthlyHeaders.map(h=>headers.indexOf(norm(h)));
  const rows=dataRows(grid,index,mapping(key,grid[index]),key).map(({line,fields,cells})=>{
    const row=Object.fromEntries(columns.map(k=>[k,fields[k]?.trim()||""])) as Record<typeof columns[number],string>;
    return {...row,line,invoice:dateOnly(row.invoice),reportedDispatch:dateOnly(fields.dispatch||""),details:positions.map(i=>cells?.[i]?.trim()||"")};
  });
  if(!rows.length)throw new Error("No Monthly Trip Details rows in this report.");
  return {source,file,rows,header:index,grid};
}

export function historyUpload({source,file,grid}:Batch|FreightBatch|ExitBatch){
  return {source,file,grid};
}

export function liveReports(state:State){
  const reports=new Map<string,Batch>();
  for(const e of Object.values(state.rows)){
    if(e.error||!["IMP-01","IMP-02"].includes(e.source))continue;
    const source=e.source==="IMP-01"?"BID":"TVPB";
    const key=source+e.file;
    if(!reports.has(key))reports.set(key,{source,file:e.file,rows:[]});
    const fields=Object.fromEntries(columns.map(k=>[k,e.fields[k]||""])) as Record<typeof columns[number],string>;
    reports.get(key)!.rows.push({...fields,line:e.line});
  }
  return [...reports.values()];
}

export function compareHistory(rows:Historical[],batches:Batch[],live:Batch[]=[]){
  const key=(m:Movement,vin:string)=>m+"|"+id(vin);
  const counts=new Map<string,number>(),index=new Map<string,Candidate[]>(),other=new Set<string>();
  for(const row of rows){
    const k=key(row.source,row.vin);
    counts.set(k,(counts.get(k)||0)+1);
    other.add(k);
  }
  const monthly:Candidate[]=[];
  const byTrip=new Map<string,Candidate[]>(),trips=new Set(rows.map(r=>key(r.source,r.trip))); 
  for(const batch of [...live,...batches]){
    const isLive=live.includes(batch);
    const seen=new Set<string>();
    for(const row of batch.rows){
      const k=key(batch.source,row.vin);
      const trip=key(batch.source,row.trip);
      if(!inPeriod(row.invoice)&&!(isLive&&(counts.has(k)||trips.has(trip))))continue;
      const entry={...row,file:batch.file,source:batch.source,live:isLive};
      const list=index.get(k)||[];
      // Identical rows from overlapping downloads are evidence of the same movement.
      if(id(row.vin)&&!seen.has(k)&&list.some(r=>columns.every(c=>id(r[c])===id(row[c]))&&r.reportedDispatch===row.reportedDispatch&&
        (!r.details||!row.details||r.details.slice(1).every((v,i)=>id(v)===id(row.details![i+1]))))){
        seen.add(k);continue;
      }
      seen.add(k);monthly.push(entry);
      if(id(row.trip)){
        if(!byTrip.has(trip))byTrip.set(trip,[]);
        byTrip.get(trip)!.push(entry);
      }
      if(id(row.vin)){list.push(entry);index.set(k,list);other.add(k);}
    }
  }
  const results:Result[]=rows.map(record=>{
    const k=key(record.source,record.vin),issues:string[]=[];
    const tripRows=byTrip.get(key(record.source,record.trip))||[];
    const exact=tripRows.filter(r=>id(record.vin)&&id(r.vin)===id(record.vin));
    const matches=exact.length?exact:tripRows.length?tripRows:index.get(k)||[];
    if(!id(record.trip))issues.push("Missing Trip No");
    if(tripRows.length&&!exact.length)issues.push("Trip found, VIN differs or missing");
    if(exact.length&&index.get(k)!.some(r=>id(r.trip)!==id(record.trip)))issues.push("Monthly VIN on another trip");
    const vin=id(record.vin);
    if(!vin)issues.push("Missing VIN");
    if(record.errors.length)issues.push("Excel error · "+record.errors.join(", "));
    if(record.merged.vin)issues.push("Merged VIN");
    if(vin&&counts.get(k)!>1)issues.push("Repeated historical VIN");
    if(vin&&other.has(key(record.source==="BID"?"TVPB":"BID",vin)))issues.push("VIN in both movements");
    if(matches.length>1)issues.push("Multiple monthly rows");
    const r=matches[0];
    if(matches.length===1){
      for(const [field,label] of [["trip","Trip"],["load","Load"],["invoice","Invoice date"],["vehicle","Carrier"],["engine","Engine"]] as const){
        const clean=field==="vehicle"?norm:id;
        if(field==="engine"&&(!r[field]||!record[field]))continue;
        if(!clean(record[field])||clean(record[field])!==clean(r[field]))issues.push(label+" differs or missing");
      }
      if(!inPeriod(r.invoice))issues.push("Current record outside period");
    }
    const reason=issues.join(" · ")||(!r?"No monthly trip match":"");
    return {record,matches,status:issues.length?"Review":r?"Matched":"Waiting",reason};
  });
  return {results,onlyMonthly:monthly.filter(r=>!id(r.vin)||!counts.has(key(r.source,r.vin)))};
}
