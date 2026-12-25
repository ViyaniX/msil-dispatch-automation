import {dateOnly,dateValid,id} from "./cns-model.ts";
import {monthlyHeaders,type Result,type Historical} from "./dispatch-history.ts";
import type {TripMatch} from "./history-freight.ts";
import type {Sheet,Cell} from "./cns-reports.ts";
import {dispatchMonth,dispatchMonths,dispatchSheets,additionsSheet,type Audit} from "./history-dispatch-check.ts";

export const reportMonths=dispatchMonths;
const amount=(v:string)=>/^\d{1,10}(\.\d{1,2})?$/.test(v)?Number(v):"";
const clean=(v:Cell)=>typeof v==="string"&&/^\s*[=+@-]/.test(v)?"'"+v:v;
const date=(v:string)=>dateValid(dateOnly(v))?dateOnly(v):"";

export function prepareMonths(results:Result[],trips:TripMatch[],additions:Audit["additions"]=[],exits?:Audit["exits"]){
  const linked=new Map<Historical,TripMatch>();
  for(const t of trips)for(const r of t.legacy)linked.set(r,t);
  const counted=new Set<TripMatch>();
  return reportMonths.map(month=>{
    const primary:Sheet={name:month+" Primary",header:monthlyHeaders,rows:[],raw:true};
    const secondary:Sheet={name:month+" Secondary",header:monthlyHeaders,rows:[],raw:true};
    const review:Cell[][]=[];
    let matched=0;
    for(const {record:r,status,reason,matches} of results){
      const exit=exits?.get(r);
      const effective=exit?.date?{...r,dispatch:exit.date}:r;
      if(dispatchMonth(effective)!==month||!dateValid(effective.dispatch)&&r.year&&r.year!=="2026")continue;
      const sheet=r.source==="BID"?primary:secondary;
      const serial=sheet.rows.length+1;
      const trip=linked.get(r);
      const official=status==="Matched"?matches[0]?.details:undefined;
      const issues=new Set<string>();
      if(!dateValid(effective.dispatch))issues.add("Missing dispatch date");
      if(exit?.issue)issues.add(exit.issue+" · workbook month used");
      if(exit?.date&&exit.date!==r.dispatch)issues.add("Exit "+exit.date+" used. Workbook dispatch "+(r.dispatch||"missing"));
      if(status==="Review")issues.add(reason);
      if(trip?.status==="Review")trip.issues.forEach(i=>issues.add(i));
      if(trip?.status==="Waiting")issues.add("Awaiting TVPFret");
      if(!trip&&!official)issues.add("Monthly Trip Details required");
      const evidence=trip?.status==="Matched"&&status!=="Review"?trip.evidence:[];
      function single(field:"total"|"forCode"|"mode",label:string){
        const values=new Set(evidence.map(e=>e[field]).filter(Boolean));
        if(values.size>1)issues.add("Conflicting "+label);
        return values.size===1?[...values][0]||"":"";
      }
      const total=single("total","TOT_FREIGHT"),forCode=single("forCode","FOR_CD"),mode=single("mode","T_MODE");
      const row:Cell[]=[serial,"",forCode,r.dealer,r.load,r.trip,r.vehicle,r.invoice,r.city,"",r.group,mode,
        r.delivery||"","","","","",r.engine,r.vin,r.model,"",""];
      if(official){
        for(let i=1;i<monthlyHeaders.length;i++)if(official[i])row[i]=official[i];
        if(forCode&&official[2]&&id(forCode)!==id(official[2]))issues.add("For code differs");
        if(mode&&official[11]&&id(mode)!==id(official[11]))issues.add("Mode differs");
      }
      for(const i of [7,12,13]){
        const v=String(row[i]);
        row[i]=date(v);
        if(v&&!row[i])issues.add("Check "+monthlyHeaders[i]);
      }
      const supplied=official?.[14]||"";
      if(supplied&&amount(supplied)==="")issues.add("Invalid monthly freight");
      if(supplied&&total&&amount(supplied)!==amount(total))issues.add("Monthly freight differs from TOT_FREIGHT");
      if(r.source==="BID"&&!supplied&&amount(total)==="")issues.add("Missing or invalid trip freight");
      // A trip can span several VIN rows. Never multiply the total by the vehicle count.
      if(!issues.size&&trip?.status==="Matched")matched++;
      if(supplied&&(!trip||!counted.has(trip))){
        row[14]=amount(supplied);
        if(trip&&row[14]!=="")counted.add(trip);
      }
      else if(trip&&!issues.size&&r.source==="BID"&&!counted.has(trip)){
        row[14]=amount(total);counted.add(trip);
      }
      const check=issues.size?"Review":"Reconstructed";
      if(!official)issues.add("Check fields absent from dispatch and TVPFret");
      sheet.rows.push(row.map(clean));
      if(issues.size)review.push([month,r.source==="BID"?"Primary":"Secondary",serial,r.line,r.trip,r.vin,
        check,[...issues].join(", "),trip?.evidence.map(e=>e.file+" #"+e.line).join(", ").slice(0,32000)||""].map(clean));
    }
    const extra=additions.filter(a=>a.month===month);
    for(const {record:r,forCode,mode,total,basis,date:reference,files} of extra){
      const sheet=r.source==="BID"?primary:secondary;
      const serial=sheet.rows.length+1;
      sheet.rows.push([serial,"",forCode,"",r.load,r.trip,r.vehicle,date(r.invoice),r.city,"",r.group,mode,
        "","",r.source==="BID"?amount(total):"","","","","","","",""].map(clean));
      review.push([month,r.source==="BID"?"Primary":"Secondary",serial,"",r.trip,"","TVPFret only",
        "Month from "+basis+" "+reference+". Confirm dispatch and VINs.",files].map(clean));
    }
    return {month,primary,secondary,review,matched,extra:extra.length};
  });
}
export type MonthReport=ReturnType<typeof prepareMonths>[number];
export function monthlySheets(months:MonthReport[]):Sheet[]{
  return [...months.flatMap(m=>[m.primary,m.secondary]),{
    name:"Review",header:["Month","Movement","S.No","Dispatch row","Trip No","VIN Number","Status","Check","TVPFret file and row"],
    rows:months.flatMap(m=>m.review)
  }];
}

export async function monthlyWorkbook(months:MonthReport[],audit?:Audit){
  const {workbook}=await import("./cns-export.ts");
  const selected=new Set(months.map(m=>m.month));
  const include=(r:{month:string})=>selected.has(r.month)||r.month==="Review"&&selected.size===reportMonths.length;
  const sheets=monthlySheets(months);
  if(audit){
    sheets.push(...dispatchSheets({checks:audit.checks.filter(include),loads:audit.loads.filter(include)}));
    const missing=audit.additions.filter(include);
    if(missing.length)sheets.push(additionsSheet(missing));
  }
  const book=await workbook(sheets,Date.now());
  for(const ws of book.worksheets){
    ws.views=[{state:"frozen",xSplit:1,ySplit:1,showGridLines:false}];
    ws.pageSetup.printTitlesRow="1:1";
    ws.pageSetup.margins={top:0.25,bottom:0.25,left:0.25,right:0.25,header:0.1,footer:0.1};
    if(ws.name==="Review"){ws.getColumn(7).width=21;ws.getColumn(8).width=66;ws.getColumn(9).width=48;}
    else if(ws.columnCount===monthlyHeaders.length)ws.getColumn(15).numFmt="0.00";
    ws.eachRow((r,n)=>{
      let lines=1;
      r.eachCell((c,i)=>{
        c.font={...c.font,name:"Helvetica Neue",size:10};
        c.alignment={vertical:"middle",wrapText:true,...(n===1?{horizontal:"center" as const}:{})};
        if(c.type===3)lines=Math.max(lines,Math.ceil(String(c.value).length/Math.max(8,(ws.getColumn(i).width||15)-4)));
      });
      r.height=n===1?30:Math.min(400,lines*15);
    });
  }
  return book;
}
