import {cnsInvoice,billing,businessKey,challanMovement,displayDate,istTimestamp,customerName,expectedConsignor,mismatch,id,norm,type Job,type State,type Settings,type Evidence} from "./cns-model.ts";
import {cnsDateDefaults,groupBy,primaryPodDates,isCnsEligible,eligibilityIssues} from "./cns-engine.ts";
export const keyOf=(j:Job)=>businessKey(j.trip,j.code);
export const heads=["Sl.No","Month","Year","Invoice Date","Dispatch Date","CNS Concern","Dispatched From","Movement Category","ERP Customer Code","Customer Name","Consignor Name","Consignee Name","Consignee Address","Load No","Trip No","Carrier No","CBU Quantity","Dealer Name","Destination City","Exclusive Group","Primary TPT","Second Leg Origin","Secondary TPT","Freight Amount","CNS Eligibility Date & Time","CNS Status","CNS Number","CNS Date","CNS Update Date & Time","Bill Status","Remarks","CNS Time","POD Status","Dependencies","ERP Reconciliation","Updated By","TVP","Second Load","Second Vehicle","Dispatch Confirmation","Financial Year","Freight Source","ERP Bill Flag"];
export const podHeads=heads.map(h=>h==="Dispatch Date"?"POD Date":h);
export const reportNames:Record<number,string>={
  0:"Primary CNS Ready – BID",
  1:"Secondary CNS Ready – TVPB",
  2:"Complete CNS Register",
  3:"1068 CNS Report",
  4:"1070 CNS Report",
  5:"1069 CNS Report",
  6:"Primary TPT-wise Secondary CNS",
  7:"Pending CNS Preparation",
  9:"CNS Created Data",
  10:"Freight Pending",
  11:"Freight Summary",
  12:"ERP Matched Records",
  13:"ERP Mismatch Report",
  14:"Pending Billing",
  15:"CNS Productivity Summary",
  16:"BID Dispatch Register",
  17:"TVPB Dispatch Register",
  18:"ERP Verification Pending",
  19:"Consolidated CNS Management",
  20:"Non Eligible CNS",
  21:"Eligible CNS",
  22:"Other ERP Statuses",
};
const freight=(jobs:Job[])=>jobs.reduce((n,j)=>n+(j.amount??0),0)/100;
export const inr=(n:number)=>"₹"+n.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
export const ready=(j:Job)=>!j.cns&&j.status==="Ready for CNS Creation";
const billPending=(j:Job,s:Settings)=>billing(j,s)==="ERP Billing Pending";
/** Resolve a dashboard drill-down to the corresponding report, not a generic summary. */
export function dashboardReport(name:string){
  if(name==="1069 CNS"||name==="1069")return 5;
  const labels=name.split(" · ");
  if(labels[0]==="CNS Created")return 9; // creation activity date range
  const metric=labels[labels.length-1];
  switch(metric){
    case "Pending CNS":case "Pending CNS Creation":case "Eligible pending CNS":return 7;
    case "CNS Created":return 9;
    case "ERP Matched":return 12;
    case "ERP Mismatch":return 13;
    case "Non Eligible CNS":case "Pending eligibility":return 20;
    case "Eligible CNS":return 21;
    case "ERP Verification Pending":return 18;
    case "Other ERP statuses":case "ERP Status Not Recorded":return 22;
    case "Total CNS Requirements":{
      const movement=labels.find(label=>["1068","1070","1069"].includes(label));
      if(movement)return 3+["1068","1070","1069"].indexOf(movement);
      return labels[0]==="Secondary"||labels[0]==="Total Secondary"?6:2;
    }
    default:return name.startsWith("ERP status: ")?22:2;
  }
}
export function pick(report:number,jobs:Job[],s:Settings){
  return jobs.filter(j=>{
    switch(report){
      case 0:case 1:return ready(j)&&j.origin===(report?"TVPB":"BID");
      case 3:case 4:case 5:return j.code===["1068","1070","1069"][report-3];
      case 6:return j.origin==="TVPB";
      case 7:return j.active&&!(j.cns&&j.created);
      case 9:return !!j.cns&&!!j.created;
      case 10:return j.amount===null;
      case 12:return j.erp==="Matched";
      case 13:return mismatch(j);
      case 14:return billPending(j,s);
      case 16:case 17:return j.origin===(report===16?"BID":"TVPB")&&j.code!=="1069";
      case 20:return !isCnsEligible(j);
      case 18:return j.erp==="Verification Pending";
      case 21:return isCnsEligible(j);
      case 22:return j.erp!=="Matched"&&!mismatch(j);
      default:return true;
    }
  });
}
export type Cell=string|number;
const fy=(date:string)=>{
  if(!date)return "";
  const y=Number(date.slice(0,4))-(Number(date.slice(5,7))<4?1:0);
  return y+"–"+String(y+1).slice(2);
};
export function values(j:Job,s:Settings,i=0,podDate?:ReturnType<typeof primaryPodDates>):Cell[]{
  const fields:Record<string,string>={tripFreight:"TRIP FREIGHT",primaryFreight:"NET_PRIM_FRET_AMT",primaryGrossFreight:"PRIM_FRET_AMT",secondFreight:"SEC_FRET_AMT",secondaryFreight:"NET_SEC_FRET_AMT",secondaryGrossFreight:"SEC_FRET_AMT"};
  // Existing Secondary jobs already store TRANS_NAME in primary, even before code assignment.
  const {load,vehicle}=challanMovement(j);
  const customer=customerName(j);
  return [i+1,cnsInvoice(j).slice(0,7),cnsInvoice(j).slice(0,4),cnsInvoice(j),podDate&&j.code==="1069"?podDate(j):j.dispatch,j.concern,j.origin,j.kind,j.code,customer,j.consignor,j.consignee,j.address,load,j.trip,vehicle,j.quantity,j.dealer,j.city,j.group,j.primary,j.code==="1069"?j.tvp:"",j.secondary,j.amount===null?"":j.amount/100,istTimestamp(j.eligible),
    j.status,j.cns,j.created,istTimestamp(j.updated),billing(j,s),j.remarks,j.time,j.pod,
    [...j.issues,j.leg==="Other TPT"?"":j.leg,j.erpError].filter(Boolean).join(" · "),j.erp||(j.cns?"Verification Pending":"Manual Update Pending"),j.by,j.tvp,j.secondLoad,j.secondVehicle,j.provisional?"Provisional":j.dispatch?"Recorded":"Pending",fy(cnsInvoice(j)),fields[j.freightSource],j.bill];
}
export type Sheet={name:string;header:string[];rows:Cell[][];raw?:boolean};
export const mismatchHeaders=["Trip No","CNS Number","CNS Concern","Customer Code","Mismatch Field","System Value","ERP Value","Mismatch Status","Remarks"];
export const mismatchRows=(j:Job)=>(j.differences??[]).map(d=>{
  const show=(v:string)=>d.field.includes("Date")?v.split(", ").map(displayDate).join(", "):v;
  return [j.trip,j.cns,j.concern,j.code,d.field,show(d.system),show(d.erp),j.erp,j.remarks];
});
export {mismatch};
export function sourceSheets(items:Evidence[]):Sheet[]{
  return [...groupBy(items,e=>JSON.stringify(e.raw?.headers??Object.keys(e.fields))).entries()].map(([key,list],i)=>({
    name:list[0].source+" "+(i+1),header:JSON.parse(key),raw:true,
    rows:list.map(e=>e.raw?.values??Object.values(e.fields))
  }));
}
export function sheets(report:number,jobs:Job[],state:State,allEvidence=false):Sheet[]{
  const s=state.settings;
  const detail=(name:string,items:Job[])=>{
    const secondary=items.some(j=>j.origin==="TVPB");
    const podDate=report===5||(report===7&&items.length&&items.every(j=>j.code==="1069"))?primaryPodDates(state):undefined;
    const header=podDate?podHeads:secondary?[...heads,"Dealer Code","POD Date","Secondary Load Date","SEC_CONS","CONS_NAME"]:heads;
    const consignor=header.indexOf("Consignor Name");
    return {name,header,rows:items.map((j,i)=>{
      const row=values(j,s,i,podDate),info=j.secondaryInfo;
      row[consignor]=expectedConsignor(j);
      if(secondary)row.push(info?.dealerCode||"",info?.podDate||"",info?.sourceDate||"",info?.carrierCode||"",info?.carrierName||"");
      return row;
    })};
  };
  const summary=(name:string)=>({name,header:["CNS Concern","ERP Customer Code","Consignor Name","Required","Created","Pending","Eligible","Freight Amount","Pending Freight","ERP Matched","ERP Mismatch","ERP Verification Pending","CBU Quantity"],
    rows:[...groupBy(jobs,j=>JSON.stringify([j.concern,j.code,j.primary])).values()].map(list=>{
      const name=[...new Set(list.map(expectedConsignor).filter(Boolean))].join(" · ");
      return [list[0].concern,list[0].code,name,list.length,list.filter(j=>j.cns).length,list.filter(j=>!j.cns).length,list.filter(isCnsEligible).length,freight(list),freight(list.filter(j=>!j.cns)),list.filter(j=>j.erp==="Matched").length,list.filter(mismatch).length,list.filter(j=>j.erp==="Verification Pending").length,list.reduce((n,j)=>n+j.quantity,0)];
    })});
  const trips=new Set(jobs.map(j=>j.trip));
  const dispatch=(origin:string)=>{
    const included=groupBy(jobs.filter(j=>j.origin===origin),j=>j.trip);
    return {name:origin+" Dispatch Register",header:["Trip No","Load No","Carrier No","VIN Number","Engine No","Sales Model","Invoice Date","Dispatch Date","Consignor Name","Dealer Name","Destination City","Exclusive Group","Route","Mode","Source","Row"],
      rows:Object.values(state.rows).filter(e=>!e.meta?.hold&&!e.meta?.removed&&e.source===(origin==="BID"?"IMP-01":"IMP-02")&&included.has(e.fields.trip)).map(e=>{
        const f=e.fields,legs=included.get(f.trip)!;
        const names=f.consignor||[...new Set(legs.map(expectedConsignor).filter(Boolean))].join(" · ");
        return [f.trip,f.load,f.vehicle,f.vin,f.engine,f.model,f.invoice,legs[legs.length-1].dispatch||f.dispatch,names,f.dealer,f.city,f.group,f.route,f.mode,e.file,e.line].map(v=>v??"");
      })};
  };
  const matches=new Set(report===12?jobs.map(j=>JSON.stringify([id(j.trip),id(j.code),id(j.cns),id(s.branch)])):[]);
  const errors={name:"ERP evidence",header:["Trip No","ERP Customer Code","Consignor Name","CNS Number","CNS Date","Branch Code","Consignee Name","Consignee Address","Invoice Date","ERP Trip Sheet","ERP Trip Date","CBU Quantity","Carrier No","Bill Flag","Exception","Source","Row"],
    rows:Object.values(state.rows).filter(e=>e.source==="IMP-06"&&(report===12
      ?!e.error&&!e.meta?.removed&&!e.meta?.hold&&matches.has(JSON.stringify([id(e.fields.trip),id(e.fields.code),id(e.fields.cns),id(e.fields.branch)]))
      :(allEvidence||trips.has(e.fields.trip))&&e.error)).map(e=>{
      const f=e.fields;return [f.trip,f.code,f.consignor,f.cns,f.created,f.branch,f.consignee,f.address,f.invoice,f.sheet,f.sheetDate,f.quantity,f.vehicle,f.bill,e.error,e.file,e.line].map(v=>v??"");
    })};
  const name=reportNames[report];
  if(report===19)return [summary("Summary"),detail("Primary CNS",jobs.filter(j=>j.origin==="BID")),detail("Secondary CNS",pick(6,jobs,s)),detail("Completed",pick(9,jobs,s)),detail("Pending",pick(7,jobs,s)),detail("Exceptions",pick(13,jobs,s)),errors,dispatch("BID"),dispatch("TVPB")];
  if(report===16||report===17)return [dispatch(report===16?"BID":"TVPB")];
  if(report===13){
    const header=[...mismatchHeaders,"Consignor Name","Branch Code"];
    const groups=jobs.filter(mismatch).map(j=>{
      const rows=mismatchRows(j);
      if(!rows.length)rows.push([j.trip,j.cns,j.concern,j.code,j.erpError||"Review ERP evidence","","",j.erp,j.remarks]);
      return rows.map(row=>[...row,expectedConsignor(j),s.branch]);
    });
    const rows=groups.map(group=>group[0].map((value,i)=>i>=4&&i<=6?group.map(row=>row[i]).join("\n"):value));
    return [{name,header,rows},...(groups.some(g=>g.length>1)?[{name:"Mismatch details",header,rows:groups.flat()}]:[])];
  }
  if(report===11||report===15)return [summary(name),detail("Requirements",jobs)];
  if(report===12){
    const matched=detail(name,jobs);
    return [{name,header:[...matched.header,"Branch Code"],rows:matched.rows.map(row=>[...row,s.branch])},errors];
  }
  if(report===6)return [summary("By primary TPT"),detail(name,jobs)];
  return [detail(name,jobs)];
}

// Preserve the full register and source data. ERP evidence calls ERP Bill Flag "Bill Flag".
const excludedReportFields=new Set([
  "Dispatch Confirmation","Freight Source","ERP Bill Flag","Bill Flag","TVP","Second Load","Second Vehicle",
  "Updated By","POD Status","Dependencies","Remarks","CNS Time","CNS Update Date & Time",
  "CNS Eligibility Date & Time","Primary TPT","Second Leg Origin","Secondary TPT","Financial Year",
  "Customer Name"
]);
const secondaryExclusions=new Set([...excludedReportFields,"ERP Reconciliation","Dealer Code","POD Date","Secondary Load Date","SEC_CONS","CONS_NAME"]);
const preparationHeader=["CNS Date","Customer Name","CBU Quantity","Branch Code","Consignee Name","Consignee Address","Invoice Date","Trip No","Freight Amt"];
function preparationRow(j:Job,branch:string,date:string):Cell[]{
  return [date,customerName(j),j.quantity,branch,j.consignee,j.address,j.code==="1069"?j.created||date:cnsInvoice(j),j.trip,j.amount===null?"":j.amount/100];
}
export const matchedForBilling=(j:Job)=>j.active&&!!j.cns&&!!j.created&&j.erp==="Matched"&&
  (j.origin==="TVPB"||["1068","1070","1069"].includes(j.code));
/** Exact source headers only. Never substitute the primary TPT or trip sheet for these identifiers. */
function sourceValue(e:Evidence,field:string,header:string){
  const names=header==="TCS_NO"?["TCSNO","TCSNUMBER"]:[norm(header)];
  const matches=(e.raw?.headers??[]).flatMap((h,i)=>names.includes(norm(h))?[i]:[]);
  if(matches.length>1)return null;
  const raw=matches.length===1?String(e.raw?.values[matches[0]]??"").trim():"";
  const mapped=e.fields[field]?.trim()||"";
  return raw&&mapped&&raw!==mapped?null:raw||mapped;
}
export function reportEvidence(rows:Iterable<Evidence>,branch:string){
  const byTrip=groupBy([...rows].filter(e=>!e.error&&!e.meta?.hold&&!e.meta?.removed&&
    ["IMP-03","IMP-04","IMP-06"].includes(e.source)),e=>id(e.fields.trip));
  return (j:Job)=>{
    // IMP-06 maps INVOICE_NO to the trip key. TRIP_SHEET_NO is a separate field.
    const evidence=id(j.trip)?byTrip.get(id(j.trip))??[]:[];
    const erp=evidence.filter(e=>e.source==="IMP-06"&&id(e.fields.code)===id(j.code)&&
      !!j.cns&&id(e.fields.cns)===id(j.cns)&&!!branch&&id(e.fields.branch)===id(branch));
    const unique=(values:(string|null)[])=>[...new Set(values.filter((v):v is string=>!!v))];
    const tcsValues=erp.map(e=>sourceValue(e,"tcsNo","TCS_NO"));
    const tcs=unique(tcsValues);
    const tcsConflict=tcs.length>1||tcsValues.includes(null);
    const tcsNo=j.erp==="Matched"&&!tcsConflict?tcs[0]??"":"";
    const onward=j.origin==="BID"&&j.code==="1069";
    const yard=j.tvp==="TVPN"?"IMP-04":j.tvp==="TVPB"?"IMP-03":null;
    const second=onward&&yard&&id(j.trip)?evidence.filter(e=>e.source===yard&&
      (!id(j.secondLoad)||id(e.fields.secondLoad)===id(j.secondLoad))&&
      (!norm(j.secondVehicle||"")||norm(e.fields.secondVehicle||"")===norm(j.secondVehicle))):[];
    const pairs=second.map(e=>({code:sourceValue(e,"secTptCode","SEC_TPT_CODE"),name:sourceValue(e,"secTptName","SEC_TPTR_NAME")}));
    const codes=unique(pairs.map(p=>p.code)),names=unique(pairs.map(p=>p.name));
    const legs=new Set(second.map(e=>JSON.stringify([id(e.fields.secondLoad),norm(e.fields.secondVehicle||"")])));
    const conflict=legs.size>1||codes.length>1||names.length>1||pairs.some(p=>p.code===null||p.name===null)||
      (!!codes.length&&!!names.length&&!pairs.some(p=>p.code&&p.name));
    return {tcsNo,tcsStatus:tcsConflict?"Conflict":tcsNo?"Verified":"Missing",
      secTptCode:conflict?"":codes[0]??"",secTptName:conflict?"":names[0]??"",
      secStatus:!onward?"":conflict?"Conflict":codes.length&&names.length?"Verified":"Missing"};
  };
}
type ReportEvidence=ReturnType<typeof reportEvidence>;
const noEvidence:ReportEvidence=j=>({tcsNo:"",tcsStatus:"Missing",secTptCode:"",secTptName:"",secStatus:j.code==="1069"?"Missing":""});
const onwardHeaders=["SEC_TPT_CODE","SEC_TPTR_NAME","Secondary transporter evidence"];
export function exportSheets(report:number,jobs:Job[],state:State,allEvidence=false):Sheet[]{
  if(report===20)return [{name:reportNames[20],header:["Trip No","ERP Customer Code","CNS Concern","Dispatch Date","CNS Number","CNS Date","CNS Status","Freight Amount","Freight Source","Non Eligibility Reason"],rows:jobs.filter(j=>!isCnsEligible(j)).map(j=>[j.trip,j.code,j.concern,j.dispatch,j.cns,j.created,j.status,j.amount===null?"":j.amount/100,values(j,state.settings)[41],eligibilityIssues(j).join(" · ")||(j.amount===null?"Freight pending":"Eligibility not recorded")])}];
  if(report===7){
    const suggest=cnsDateDefaults(state);
    const pending=jobs.filter(j=>j.active&&!(j.cns&&j.created));
    const missingDate=pending.filter(j=>j.cns&&!j.created);
    return [{name:reportNames[7],header:[...preparationHeader,"Carrier No"],rows:pending.filter(j=>!j.cns)
      .map(j=>[...preparationRow(j,state.settings.branch,suggest(j)),challanMovement(j).vehicle])},
      ...(missingDate.length?[{name:"CNS Date Review",header:["Trip No","ERP Customer Code","CNS Number","CNS Date","Action"],
        rows:missingDate.map(j=>[j.trip,j.code,j.cns,j.created,"Review existing CNS date; do not create again"])}]:[])];
  }
  if(report===5){
    const evidence=reportEvidence(Object.values(state.rows),state.settings.branch);
    return sheets(report,jobs,state,allEvidence).map(({name,header,rows})=>{
      const keep=header.flatMap((field,i)=>excludedReportFields.has(field)?[]:[i]);
      return {name,header:[...keep.map(i=>header[i]==="Consignor Name"?"Consigner Name":header[i]),...onwardHeaders],
        rows:rows.map((row,i)=>{const info=evidence(jobs[i]);return [...keep.map(k=>row[k]),info.secTptCode,info.secTptName,info.secStatus];})};
    });
  }
  const excluded=report===6||report===15?secondaryExclusions:excludedReportFields;
  return sheets(report,jobs,state,allEvidence).map(({name,header,rows})=>{
    const keep=header.flatMap((field,i)=>excluded.has(field)?[]:[i]);
    return {name,header:keep.map(i=>header[i]==="Consignor Name"?"Consigner Name":header[i]),rows:rows.map(row=>keep.map(i=>row[i]))};
  });
}

/** Explicit allowlist: no financial values or unrestricted remarks in shared reports. */
export function sharedCnsSheets(jobs:Job[],evidence:ReportEvidence=noEvidence):Sheet[]{
  const items=jobs.filter(matchedForBilling).sort((a,b)=>a.created.localeCompare(b.created)||a.trip.localeCompare(b.trip));
  const header=["Movement","Trip No","ERP Customer Code","Consignor Name","Consignee Name","Consignee Address","CNS Number","CNS Date","Invoice Date","Dispatch Date","Carrier No","CBU Quantity","ERP Reconciliation","TCS No"];
  const detail=(name:string,list:Job[]):Sheet=>{
    const onward=name==="1069";
    return {name,header:onward?[...header,...onwardHeaders]:header,rows:list.map(j=>{
      const info=evidence(j);
      const row:Cell[]=[j.concern,j.trip,j.code,expectedConsignor(j),j.consignee,j.address,j.cns,j.created,cnsInvoice(j),j.dispatch,challanMovement(j).vehicle,j.quantity,"Matched",info.tcsNo];
      if(!onward)return row;
      return [...row,info.secTptCode,info.secTptName,info.secStatus];
    })};
  };
  return [{name:"Customer Summary",header:["ERP Customer Code","Consignor Name","Movement","Total CNS"],rows:[...groupBy(items,j=>JSON.stringify([j.code,expectedConsignor(j),j.concern])).values()].map(list=>[list[0].code,expectedConsignor(list[0]),list[0].concern,list.length])},
    detail("Consolidated Data",items),...["1068","1070","1069","Secondary"].map(code=>detail(code,items.filter(j=>code==="Secondary"?j.origin==="TVPB":j.origin==="BID"&&j.code===code)))];
}

