import {exitLookup} from "./history-exit.ts";
import {businessKey,dateValid,id,initial,norm,normalized,type Evidence,type Fields,type Settings} from "./cns-model.ts";
import {groupBy,prepare} from "./cns-engine.ts";
import type {Historical,Result,Snapshot} from "./dispatch-history.ts";
import type {Sheet,Cell} from "./cns-reports.ts";

export const categories=["1068","1070","1069","TVPB to Dealer","Unclassified"] as const;
export const dispatchMonths=["April","May","June","July","August","September","October","November"];
export function dispatchMonth(r:Historical){
  if(!dateValid(r.dispatch))return r.month;
  return r.dispatch.startsWith("2026-")?dispatchMonths[Number(r.dispatch.slice(5,7))-4]||"":"";
}
const distinct=(a:string[])=>[...new Set(a.filter(Boolean))];
const one=(a:string[])=>{const values=distinct(a);return values.length===1?values[0]:"";};
const validQty=(q:string)=>/^\d+(\.0+)?$/.test(q)&&Number(q)>0&&Number.isSafeInteger(Number(q));
const tripKey=(r:Historical)=>businessKey(r.source,r.trip);
const loadKey=(r:Historical)=>businessKey(r.source,r.load||"#missing-"+r.line);
const sourceRows=(rs:Historical[])=>rs.filter(r=>r.line>0).map(r=>r.line).join(", ");
const dateOf=(rs:Historical[])=>one(rs.map(r=>r.dispatch))||"";
const monthOf=(rs:Historical[])=>one(rs.map(dispatchMonth))||"Review";

// Keep freight-only trips as staged candidates, never as confirmed dispatches or VINs.
export function missingTrips(snapshot:Snapshot,settings:Settings,lookup:ReturnType<typeof exitLookup>){
  const existing=new Set(snapshot.rows.map(tripKey));
  const candidates=(snapshot.freight||[]).flatMap(b=>b.rows.map(row=>({
    row,file:b.file,yard:b.source,source:b.source==="IMP-05"?"TVPB" as const:"BID" as const
  }))).filter(x=>x.row.trip&&!existing.has(businessKey(x.source,x.row.trip)));
  const additions=[];
  for(const entries of groupBy(candidates,x=>businessKey(x.source,x.row.trip)).values()){
    const {source,row,yard}=entries[0],secondary=source==="TVPB";
    const fields=entries.map(e=>e.row.fields||{});
    let basis=secondary?"SEC_LOAD_DATE (provisional)":"INV_DATE";
    const dates=fields.map(f=>secondary?f.secondDate:f.invoice);
    let date=one(dates);
    const codes=fields.map(f=>secondary?f.cons:f.trtr).filter(Boolean);
    if(codes.some(c=>/^T\d{3}$/.test(id(c))&&!settings.tli.some(t=>norm(t)===norm(c))))continue;
    const inScope=(d:string)=>dateValid(d)&&d>="2026-04-01"&&d<"2026-12-01";
    const value=(key:"load"|"vehicle"|"invoice"|"forCode"|"mode"|"total")=>one(entries.map(e=>e.row[key]||""));
    const record:Historical={source,line:0,month:"",year:"2026",dispatch:"",trip:row.trip,load:value("load"),vehicle:value("vehicle"),
      invoice:value("invoice"),group:secondary?"":entries.every(e=>e.yard===yard)?yard==="IMP-03"?"TVPB":"TVPN":"",
      city:one(fields.map(f=>f.city)),vin:"",model:"",engine:"",dealer:"",created:"",cns:"",consigner:"",consignee:"",
      remarks:"",merged:{},errors:[],formula:[]};
    const exit=secondary?lookup(record):undefined;
    if(exit?.date){
      if(!inScope(exit.date))continue;
      date=exit.date;basis="Load exit";record.dispatch=date;
    }else if(!dates.some(inScope))continue;
    const month=record.month=dateValid(date)?dispatchMonths[Number(date.slice(5,7))-4]:"Review";
    additions.push({record,basis,date,month,reported:reportedQuantity(fields),forCode:value("forCode"),mode:value("mode"),total:value("total"),
      files:entries.map(e=>e.file+" #"+e.row.line).join(", ")});
  }
  return additions;
}

export function dispatchAudit(snapshot:Snapshot,comparison:Result[],settings:Settings){
  const lookup=exitLookup(snapshot,settings.tli);
  const additions=missingTrips(snapshot,settings,lookup);
  const exits=new Map<Historical,ReturnType<typeof lookup>>();
  const originals=new Map<Historical,Historical>();
  const rows=[...snapshot.rows,...additions.map(a=>a.record)].map(r=>{
    if(r.source!=="TVPB")return r;
    const exit=lookup(r);
    exits.set(r,exit);
    // Only the report copy follows gate-out. Keep the original for comparison and provenance.
    const effective=exit.date?{...r,dispatch:exit.date}:r;
    originals.set(effective,r);
    return effective;
  }).filter(r=>dispatchMonths.includes(dispatchMonth(r))||r.month==="Review");
  const vins=groupBy(rows.filter(r=>id(r.vin)),r=>id(r.vin));
  function coverage(rs:Historical[]){
    const unique=distinct(rs.map(r=>id(r.vin)));
    const issues:string[]=[];
    if(rs.some(r=>!id(r.vin)))issues.push("Missing VIN");
    if(rs.some(r=>r.merged.vin||r.errors.includes("vin")))issues.push("Check source VIN");
    if(unique.some(v=>(vins.get(v)?.length||0)>1))issues.push("Repeated VIN");
    return {quantity:unique.length,issues};
  }
  const loads=[...groupBy(rows,loadKey).values()].map(rs=>{
    const r=rs[0],{quantity,issues}=coverage(rs);
    const reported=one(rs.map(x=>x.count||""));
    if(!r.load)issues.push("Missing load");
    if(!validQty(reported))issues.push("Missing or conflicting load count");
    else if(Number(reported)!==quantity)issues.push("Load quantity differs");
    if(!dateValid(dateOf(rs)))issues.push("Check dispatch date");
    return {month:monthOf(rs),source:r.source,load:r.load,dispatch:dateOf(rs),reported,quantity,
      trips:distinct(rs.map(x=>id(x.trip))).length,lines:sourceRows(rs),issues};
  });

  // Run the production classifier on a disposable state. No live jobs, CNS numbers or eligibility are saved.
  const state=initial();
  state.settings=settings;
  let seq=0;
  const put=(entry:Evidence)=>{state.rows[String(++seq)]=entry;};
  const results=new Map(comparison.map(c=>[c.record,c]));
  for(const r of rows){
    const source=r.source==="BID"?"IMP-01":"IMP-02";
    const c=results.get(originals.get(r)??r),monthly=c?.status==="Matched"?c.matches[0]?.details:undefined;
    const fields=normalized(source,{trip:r.trip,load:r.load,vehicle:r.vehicle,vin:r.vin,invoice:r.invoice,
      dispatch:r.dispatch,group:r.group,dealer:r.dealer,city:r.city,forCode:monthly?.[2]||"",tripFreight:monthly?.[14]||""});
    put({source,line:r.line,file:snapshot.file,at:"",fields});
  }
  const evidence:Evidence[]=[];
  for(const b of snapshot.freight||[])for(const r of b.rows){
    if(!r.fields?.trip)continue;
    const entry={fields:r.fields,source:b.source,file:b.file,line:r.line,at:""};
    evidence.push(entry);put(entry);
  }
  prepare(state,"");
  const freight=groupBy(evidence,e=>businessKey(e.source,e.fields.trip));
  const groups=groupBy(rows,tripKey);
  const checks=Object.values(state.jobs).map(job=>{
    const rs=groups.get(businessKey(job.origin,job.trip))!;
    const {quantity,issues}=coverage(rs);
    const secondary=job.origin==="TVPB";
    const category=secondary?"TVPB to Dealer":job.code||"Unclassified";
    const direct=category==="1068";
    const source=secondary?"IMP-05":job.tvp==="TVPN"?"IMP-04":"IMP-03";
    const candidates=job.tvp?freight.get(businessKey(source,job.trip))||[]:[];
    if(direct&&["IMP-03","IMP-04","IMP-05"].some(s=>freight.has(businessKey(s,job.trip))))
      issues.push("TVPFret found for direct trip. Check movement");
    const exact=secondary?candidates.filter(e=>e.fields.secondLoad===job.load):[];
    const selected=exact.length?exact:candidates;
    const records=selected.map(e=>e.fields);
    const base=rs[0];
    const dispatch=dateOf(rs);
    const monthly=rs.map(r=>results.get(r)).filter(c=>c?.status==="Matched").map(c=>c!.matches[0]);
    const workbook=rs.map(r=>originals.get(r)??r);
    const workbookDate=base.line?dateOf(workbook):"";
    const exitRows=workbook.map(r=>exits.get(r));
    const reference=secondary?exitRows.map(e=>e?.date||""):monthly.map(m=>m.reportedDispatch||"");
    const exitIssue=secondary?distinct(exitRows.map(e=>e?.issue||"")).join(", "):"";
    const comparisonDate=one(reference);
    const dateStatus=exitIssue||(!base.line?"TVPFret only":!dateValid(workbookDate)||workbook.some(r=>!dateValid(r.dispatch))?"Check workbook":
      distinct(reference).length>1?"Conflicting dates":!dateValid(comparisonDate)?
      "Workbook only":comparisonDate===workbookDate?"Same date":"Different dates");
    const load=one(rs.map(r=>id(r.load))),vehicle=one(rs.map(r=>norm(r.vehicle)));
    if(!load||!vehicle||!job.trip)issues.push("Missing or conflicting trip identifiers");
    if(category==="Unclassified")issues.push("Check destination");
    if(!direct&&!records.length)issues.push("No TVPFret row");
    if(records.some(f=>id(secondary?f.secondLoad:f.load)!==load||norm(secondary?f.secondVehicle:f.vehicle)!==vehicle))
      issues.push("Check load or carrier");
    if(job.code==="1069"&&(!job.load||!job.vehicle))issues.push("Missing second leg");
    if(records.some(f=>f.vin&&!rs.some(r=>id(r.vin)===id(f.vin))))issues.push("VIN differs");
    if(direct&&monthly.length!==rs.length)issues.push("Awaiting Monthly Trip Details");
    const q=reportedQuantity(records);
    const reported=direct?(monthly.length===rs.length?distinct(monthly.map(r=>id(r.vin))).length:null):q;
    const qtyStatus=!base.line?"TVPFret only":issues.some(i=>i.includes("VIN"))?"Check VIN":reported===null?
      (records.length?"Check source quantity":"Unavailable"):reported!==quantity?"Different quantity":"Same quantity";
    return {category,month:monthOf(rs),trip:job.trip,load:job.load,vehicle:job.vehicle,source:base.source,
      dispatch,workbookDate,comparisonDate,dateStatus,attachment:one(records.map(f=>f.secondDate)),
      exitFiles:distinct(exitRows.map(e=>e?.files||"")).join(", "),quantity,reported,qtyStatus,issues,lines:sourceRows(rs),
      invoice:job.invoice,freightInvoice:one(records.map(r=>r.invoice)),
      originalMonth:base.line?distinct(rs.map(r=>r.month)).join(", "):"",appIssues:job.issues,
      references:(direct?monthly:selected).map(r=>r.file+" #"+r.line).join(", ")};
  });
  return {checks,loads,additions,exits};
}

function reportedQuantity(records:Fields[]){
  if(!records.length||records.some(r=>!validQty(r.qty)))return null;
  if(records.some(r=>r.vin)){
    if(records.some(r=>!r.vin||Number(r.qty)!==1))return null;
    return distinct(records.map(r=>id(r.vin))).length;
  }
  const values=new Set(records.map(r=>Number(r.qty)));
  return values.size===1?[...values][0]:null;
}
export type Audit=ReturnType<typeof dispatchAudit>;
const safe=(v:Cell)=>typeof v==="string"&&/^\s*[=+@-]/.test(v)?"'"+v:v;
export function dispatchSheets(audit:Pick<Audit,"checks"|"loads">):Sheet[]{
  const sheets=categories.map(category=>({
    name:category,header:["Trip No","Dispatch Date","CBUs by VIN",category==="1068"?"Monthly CBUs":"TVPFret QTY","Quantity check",
      category==="TVPB to Dealer"?"Load Exit Date":"Monthly Dispatch Date","Date check","Load No","Carrier No","Dispatch month","Workbook month",
      "Dispatch rows","Source file and row","Link checks","Main app issues","Workbook Invoice Date","TVPFret Invoice Date",...(category==="TVPB to Dealer"?["Workbook Dispatch Date","Load Attach Date","Exit file and row"]:[])],
    rows:audit.checks.filter(r=>r.category===category).map(r=>[r.trip,r.dispatch,r.lines?r.quantity:"",r.reported??"",r.qtyStatus,
      r.comparisonDate,r.dateStatus,r.load,r.vehicle,r.month,r.originalMonth,r.lines,r.references,r.issues.join(", "),r.appIssues.join(", "),
      r.lines?r.invoice:"",r.freightInvoice,...(category==="TVPB to Dealer"?[r.workbookDate,r.attachment,r.exitFiles]:[])].map(safe))
  })).filter(s=>s.name!=="Unclassified"||s.rows.length);
  return [...sheets,{name:"Load quantities",header:["Movement","Load No","Dispatch Date","Workbook CBUs","Distinct VINs","Trips","Check","Dispatch rows"],
    rows:audit.loads.map(r=>[r.source,r.load,r.dispatch,validQty(r.reported)?Number(r.reported):"",r.lines?r.quantity:"",r.trips,r.lines?r.issues.join(", ")||"Matched":"TVPFret only",r.lines].map(safe))}];
}

export function additionsSheet(additions:Audit["additions"]):Sheet{
  return {name:"TVPFret only",header:["Month","Movement","Trip No","Load No","Carrier No","TVPFret QTY","Date basis","Source Date","TVPFret file and row"],
    rows:additions.map(({record:r,basis,date,reported,files})=>[r.month,r.source,r.trip,r.load,r.vehicle,reported??"",basis,date,files].map(safe))};
}
