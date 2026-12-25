import {exitColumn} from "./history-exit.ts";
import {dateOnly,id,norm,mapping,normalized,type Fields} from "./cns-model.ts";
import {readPortalFile,dataRows} from "./msil-file.ts";
import {inPeriod,type Snapshot,type Monthly,type Movement,type Historical,type HistoryFile} from "./dispatch-history.ts";

export type YardSource="IMP-03"|"IMP-04"|"IMP-05";
export type FreightLine={line:number;trip:string;invoice:string;load:string;vehicle:string;qty:string;
  exit?:string;amount:string;second:string;vin:string;transporter:string;total?:string;forCode?:string;mode?:string;fields?:Fields};
export type FreightBatch=HistoryFile&{source:YardSource;rows:FreightLine[]};
export type Trip={source:Movement;trip:string;yard:YardSource;records:Monthly[];legacy:Historical[];invoice:string};
export const freightName={"IMP-03":"Bangalore","IMP-04":"Nagpur","IMP-05":"Secondary"};
const key=(yard:YardSource,trip:string)=>yard+"|"+id(trip);
export function tripIndex(snapshot:Snapshot){
  const trips=new Map<string,Trip>();
  function add(source:Movement,r:Monthly,legacy?:Historical){
    if(!inPeriod(r.invoice)||!id(r.trip))return;
    const yard=source==="TVPB"?"IMP-05":id(r.group)==="TVPB"?"IMP-03":id(r.group)==="TVPN"?"IMP-04":null;
    if(!yard)return;
    const k=key(yard,r.trip);
    if(!trips.has(k))trips.set(k,{source,trip:id(r.trip),yard,records:[],legacy:[],invoice:r.invoice});
    const t=trips.get(k)!;
    if(legacy)t.legacy.push(legacy);
    t.records.push(r);
  }
  for(const r of snapshot.rows)add(r.source,r,r);
  for(const b of snapshot.batches)for(const r of b.rows)add(b.source,r);
  return trips;
}

export function projectFreight(source:YardSource,line:number,fields:Fields):FreightLine{
  const f=normalized(source,fields),secondary=source==="IMP-05";
  return {line,fields:f,trip:id(f.trip),invoice:f.invoice||"",load:(secondary?f.secondLoad:f.load)||"",
    vehicle:(secondary?f.secondVehicle:f.vehicle)||"",qty:f.qty||"",vin:id(f.vin),
    amount:(secondary?f.secondaryGrossFreight:f.primaryGrossFreight)||"",second:secondary?"":f.secondFreight||"",
    transporter:f.trans||""};
}
export async function readFreight(file:File,source:YardSource):Promise<FreightBatch>{
  return freightReport(await readPortalFile(file),file.name,source);
}
export function freightReport(grid:string[][],file:string,source:YardSource):FreightBatch{
  const secondary=source==="IMP-05";
  const index=grid.slice(0,25).findIndex(h=>{
    const m=mapping(source,h);
    return m.trip>=0&&m.invoice>=0&&m[secondary?"secondaryGrossFreight":"primaryGrossFreight"]>=0&&
      (secondary?m.secondLoad>=0&&m.secondVehicle>=0&&(m.secondDate>=0||m.cons>=0||exitColumn(h)>=0):
        m.load>=0&&m.vehicle>=0&&!h.some(v=>["SECLOADDATE","SECCONS"].includes(norm(v))));
  });
  if(index<0)throw new Error("Check the TVPFret layout and selected movement for "+file);
  const items=dataRows(grid,index,mapping(source,grid[index]),source);
  if(!items.length)throw new Error("No TVPFret rows in this report.");
  const headers=grid[index].map(norm);
  const exit=secondary?exitColumn(headers):-1;
  const total=headers.indexOf("TOTFREIGHT"),mode=headers.indexOf("TMODE");
  return {source,file,grid,header:index,rows:items.map(r=>({
    ...projectFreight(source,r.line,r.fields),exit:dateOnly(r.cells?.[exit]||""),forCode:r.fields.forCode?.trim()||"",
    mode:secondary?"":r.cells?.[mode]?.trim()||"",
    total:secondary?"":normalized(source,{primaryGrossFreight:r.cells?.[total]||""}).primaryGrossFreight||""
  }))};
}
export function eligibleFreight(index:Map<string,Trip>,batch:FreightBatch){
  return batch.rows.filter(r=>inPeriod(r.invoice)&&index.has(key(batch.source,r.trip)));
}
export type TripMatch=Trip&{evidence:(FreightLine&{file:string})[];status:"Waiting"|"Matched"|"Review";issues:string[];amount:string;second:string};
export function matchFreight(index:Map<string,Trip>,files:FreightBatch[]):TripMatch[]{
  const byTrip=new Map<string,TripMatch["evidence"]>();
  for(const b of files)for(const row of eligibleFreight(index,b)){
    const k=key(b.source,row.trip);
    if(!byTrip.has(k))byTrip.set(k,[]);
    byTrip.get(k)!.push({...row,file:b.file});
  }
  return [...index.entries()].map(([k,t])=>{
    const evidence=byTrip.get(k)||[],issues=new Set<string>();
    const vins=new Set(t.records.map(r=>id(r.vin)).filter(Boolean));
    const amounts=new Set<string>(),seconds=new Set<string>();
    for(const f of evidence){
      for(const [field,label] of [["invoice","Invoice date"],["load","Load No"],["vehicle","Carrier No"]] as const){
        const clean=field==="vehicle"?norm:id;
        if(!clean(f[field])||t.records.some(r=>clean(r[field])!==clean(f[field])))issues.add(label+" differs or missing");
      }
      if(f.vin&&!vins.has(id(f.vin)))issues.add("VIN differs");
      if(f.qty&&Number(f.qty)!==vins.size&&!(f.vin&&Number(f.qty)===1))issues.add("CBU quantity differs");
      if(!/^\d{1,10}\.\d{2}$/.test(f.amount))issues.add("Missing or invalid freight");
      else amounts.add(f.amount);
      if(f.second){
        if(!/^\d{1,10}\.\d{2}$/.test(f.second))issues.add("Invalid second-leg amount");
        else seconds.add(f.second);
      }
    }
    if(evidence.some(e=>e.vin)&&new Set(evidence.map(e=>e.vin).filter(Boolean)).size!==vins.size)issues.add("Partial VIN coverage");
    if(evidence.length&&t.records.some(r=>!id(r.vin)))issues.add("Missing VIN");
    if(amounts.size>1||seconds.size>1)issues.add("Conflicting freight amounts");
    if(new Set(evidence.map(e=>norm(e.transporter)).filter(Boolean)).size>1)issues.add("Conflicting transporters");
    return {...t,evidence,issues:[...issues],status:!evidence.length?"Waiting":issues.size?"Review":"Matched",
      amount:issues.size?"":[...amounts][0]||"",second:issues.size?"":[...seconds][0]||""};
  });
}
