export const sourceNames={
  "IMP-01":"Monthly Trip Details · Primary","IMP-02":"Monthly Trip Details · Secondary",
  "IMP-03":"TVPFret Primary · Bangalore","IMP-04":"TVPFret Primary · Nagpur",
  "IMP-05":"TVPFret Secondary","IMP-06":"ERP Query Details",
  BULK:"Completed CNS ready report"
};
export type Source=keyof typeof sourceNames;
// These ERP accounts are determined by the Primary leg. Keep dealer and TVP
// consignee details separate from the customer billed for that movement.
export const primaryErpCustomers=Object.freeze({
  "1068":"MARUTI SUZUKI INDIA LIMITED (NF)",
  "1069":"MARUTI SUZUKI INDIA LIMITED (KB BF)",
  "1070":"MARUTI SUZUKI INDIA LIMITED (KB AF)"
});
export function primaryErpName(code:string){
  return Object.hasOwn(primaryErpCustomers,code)?primaryErpCustomers[code as keyof typeof primaryErpCustomers]:"";
}
export const stockyardConsignees={
  TVPB:{name:"MSIL TVP, Bangalore(TVPB)",address:"Dabaspet"},
  TVPN:{name:"MSIL TVP, Nagpur(TVPN)",address:"Nagpur"}
} as const;
export type Fields=Record<string,string>;
const monthly:Fields={trip:"Trip No",load:"Load No",vin:"VIN Number",vehicle:"Regn No",invoice:"Invoice Date",
  dealerId:"Dealer",dealer:"Dealer Name",city:"Destination City",forCode:"For",group:"Exclusive Group",tripFreight:"TRIP FREIGHT",
  route:"ROUTE",mode:"MODE",destination:"Destination Type",dispatch:"Dispatch Date",engine:"Engine No",model:"Sales Model",
  production:"Production Model",consignee:"Consignee",remarks:"Remarks",delivery:"Delivery Date",exception:"Exception",secondaryFreight:"SEC_TPT_FRET",sourceOrigin:"Dispatched From",cns:"CNS Number",created:"CNS Date",consignor:"Consignor Name",onward:"Second Leg Transporter"};
const tvp:Fields={trip:"TRIP NO",load:"LOAD_NO",trtr:"TRTR",trans:"TRANS_NAME",vehicle:"REGN_NO",
  primaryFreight:"NET_PRIM_FRET_AMT",primaryGrossFreight:"PRIM_FRET_AMT",secondLoad:"SEC_LOAD_NO",secondVehicle:"SEC_REG_NO",secondFreight:"SEC_FRET_AMT",secTptCode:"SEC_TPT_CODE",secTptName:"SEC_TPTR_NAME",
  pod:"POD_DATE",city:"CITY",dealer:"Dealer Name",handoff:"CONSIGNEE",invoice:"INV_DATE",qty:"QTY",forCode:"FOR_CD",onward:"Second Leg Transporter",vin:"VIN Number"};
export const fields:Record<Source,Fields>={
  "IMP-01":monthly,"IMP-02":monthly,"IMP-03":tvp,"IMP-04":tvp,
  "IMP-05":{invoice:"INV_DATE",qty:"QTY",trip:"TRIP",load:"LOAD_NO",trans:"TRANS_NAME",trtr:"TRTR",secondLoad:"SEC_LOAD_NO",secondDate:"SEC_LOAD_DATE",
    secondVehicle:"SEC_REG_NO",cons:"SEC_CONS",dealer:"CONS_NAME",city:"FOR_CITY",forCode:"FOR_CD",secondaryGrossFreight:"SEC_FRET_AMT",
    pod:"POD_DATE",vin:"VIN Number"},
  "IMP-06":{trip:"INVOICE_NO",code:"CUSTOMER_CUST_CODE",consignor:"CONSIGNOR_NAME",cns:"CNS_NO",created:"CNS_DATE",time:"CNS Time",
    consignee:"CNEE_NAME",address:"CNEE_ADDRESS",quantity:"NO_OF_PKGS",vehicle:"LORRY_NO",bill:"BILL_FLAG",invoice:"INVOICE_DTAE",branch:"BRANCH_BRANCH_CODE",sheet:"TRIP_SHEET_NO",sheetDate:"TRIP_DATE",tcsNo:"TCS_NO"},
  BULK:{trip:"Trip No",code:"ERP Customer Code",cns:"CNS Number",created:"CNS Date",time:"CNS Time",remarks:"Remarks"}
};
export const id=(v:string="")=>v.trim().toUpperCase();
export const norm=(s:string)=>id(s).replace(/[^A-Z0-9]/g,"");
const aliases:Record<string,string[]>={consignor:["Consigner"],vin:["VIN"],vehicle:["Vehicle No","Carrier No","Carrier Number"],trip:["Trip Number"],
  cns:["CNS Number"],onward:["Onward TPT","Secondary TPT"],time:["CNS Creation Time"],tcsNo:["TCS Number"]};
export const requiredErpFields=["branch","code","consignor","consignee","address","created","cns","trip","invoice","quantity","bill","vehicle"];
export function mapping(source:Source,headers:string[]){
  return Object.fromEntries(Object.entries(fields[source]).map(([k,name])=>{
    const secondary=source==="IMP-05"?({trip:["Trip No"],
      secondLoad:["Secondary Load No"],secondVehicle:["Secondary Regn No"],trans:["Primary TPT"]} as Record<string,string[]>)[k]:undefined;
    const erp=source==="IMP-06"?({invoice:["INVOICE_DATE"],consignee:["CONSIGNEE_NAME"],address:["CONSIGNEE_ADDRESS"]} as Record<string,string[]>)[k]:undefined;
    const options=[name,...(aliases[k]??[]),...(secondary??[]),...(erp??[])].map(norm);
    const matches=headers.map((v,i)=>options.includes(norm(v))?i:-1).filter(n=>n>=0);
    return [k,matches.length===1?matches[0]:-1];
  }));
}
export const dateValid=(s:string)=>/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const monthNames="Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
export function displayDate(value:string){
  return dateValid(value)?[value.slice(8),monthNames[Number(value.slice(5,7))-1],value.slice(0,4)].join("-"):value;
}
const fullMonths="January February March April May June July August September October November December".split(" ");
const monthNumber=(s:string)=>Number(s)||fullMonths.findIndex(m=>
  [m,m.slice(0,3),m==="September"?"Sept":""].some(v=>v.toLowerCase()===s.toLowerCase()))+1;

function calendar(year:string,month:string,day:string){
  const iso=[year.length===2?"20"+year:year,String(monthNumber(month)).padStart(2,"0"),day.padStart(2,"0")].join("-");
  return dateValid(iso)?iso:"";
}

// Match calendar components explicitly. Never let the browser guess a locale
// or roll an impossible date into the next month.
function calendarDate(input:string,usTimestamp=false){
  if(dateValid(input))return input;
  const v=input.replace(/[\u2010-\u2015\u2212]/g,"-").replace(/[,.\s/]+/g,"-");
  const compact=/^(\d{4})(\d\d)(\d\d)$/.exec(v);
  if(compact)return calendar(compact[1],compact[2],compact[3])||calendar(v.slice(4),v.slice(2,4),v.slice(0,2));
  const iso=/^(\d{4})-(\d{1,2}|[a-z]+)-(\d{1,2})$/i.exec(v);
  if(iso)return calendar(iso[1],iso[2],iso[3]);
  const named=/^([a-z]+)-?(\d{1,2})-(\d{4}|\d{2})$/i.exec(v);
  if(named)return calendar(named[3],named[1],named[2]);
  const parts=/^(\d{1,2})-(\d{1,2}|[a-z]+)-(\d{4}|\d{2})$/i.exec(v)||
    /^(\d{1,2})([a-z]+)(\d{4}|\d{2})$/i.exec(v);
  if(!parts)return "";
  const [,a,b,y]=parts;
  // TVPFret timestamps use M/D/Y with AM/PM. Other ambiguous dates are day first.
  return Number(b)>12||usTimestamp&&Number(a)<=12&&Number(b)>0?
    calendar(y,a,b):calendar(y,b,a);
}

export function enteredDate(value:string){
  return calendarDate(value.trim());
}

function importedDate(value:string):{date:string;time?:string}{
  const v=value.trim();
  if(!v||dateValid(v))return {date:v};
  if(/^\d{5}(?:\.\d+)?$/.test(v)){
    const serial=Number(v);
    const seconds=Math.round((serial%1)*86400);
    const date=new Date((Math.floor(serial)-25569)*86400000).toISOString().slice(0,10);
    return {date,time:seconds>0&&seconds<86400?new Date(seconds*1000).toISOString().slice(11,19):undefined};
  }
  const stamp=/^(.+?)[ T](\d{1,2}):([0-5]\d)(?::([0-5]\d)(?:\.\d+)?)?\s*(AM|PM|Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$/i.exec(v);
  if(!stamp)return {date:calendarDate(v)||v};
  const [,day,h,m,s,suffix]=stamp;
  const ampm=/^(AM|PM)$/i.test(suffix||"");
  if(ampm?(+h<1||+h>12):+h>23)return {date:v};
  const date=calendarDate(day,ampm&&day.includes("/"));
  if(!date)return {date:v};
  const hour=ampm?+h%12+(suffix.toUpperCase()==="PM"?12:0):+h;
  const time=String(hour).padStart(2,"0")+":"+m+(s?":"+s:"");
  if(suffix&&!ampm){
    const instant=Date.parse(date+"T"+time+suffix.toUpperCase());
    if(!Number.isFinite(instant))return {date:v};
    const ist=new Date(instant+19800000).toISOString();
    return {date:ist.slice(0,10),time:ist.slice(11,19)};
  }
  return {date,time};
}

export function dateOnly(value:string){
  return importedDate(value).date;
}

export function dateHeader(header:string){
  return header.trim().toUpperCase()==="INVOICE_DTAE"||/(?:^|[^a-z])date(?:$|[^a-z])/i.test(header)||dates.includes(header);
}

export function displayCell(header:string,value:string){
  if(!value||!dateHeader(header))return value;
  const date=dateOnly(value);
  if(!dateValid(date))return value;
  const time=/time/i.test(header)&&/^\d{4}-\d\d-\d\d (\d\d:\d\d:\d\d)$/.exec(value);
  return displayDate(date)+(time?" "+time[1]:"");
}
export const amounts=["tripFreight","primaryFreight","primaryGrossFreight","secondFreight","secondaryGrossFreight","secondaryFreight"];
export const dates=["invoice","dispatch","pod","secondDate","created","sheetDate"];
export function normalized(source:Source,input:Fields){
  const f:Fields={};
  for(const key of Object.keys(fields[source])){
    let v=(input[key]??"").trim();
    if(!v)continue;
    if(["vin","trip","code","destination","group","cns","load","secondLoad","branch"].includes(key))v=id(v);
    if(dates.includes(key)){
      const parsed=importedDate(v);
      v=parsed.date;
      if(key==="created"&&parsed.time)f.time=parsed.time;
    }
    if(key==="time"&&/^0\.\d+$/.test(v)){
      const seconds=Math.round(Number(v)*86400);
      if(seconds<86400)v=new Date(seconds*1000).toISOString().slice(11,19);
    }
    if(amounts.includes(key)){
      if(["IMP-03","IMP-04","IMP-05"].includes(source))v=v.replace(/^₹\s*/,"").replace(/\.([0-9]{2})0+$/,".$1");
      if(/^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(v))v=v.replace(/,/g,"");
      if(/^\d{1,10}(\.\d{1,2})?$/.test(v))v=Number(v).toFixed(2);
    }
    f[key]=v;
  }
  return f;
}
export type Settings={addresses:{TVPB:string;TVPN:string};customers:{name:string;code:string;customer:string}[];
  dealerGroups:string[];branch:string;tli:string[];billed:string[];notBill:string[];pending:string[]};
export type Input={merged?:string[];line:number;fields:Fields;cells?:string[]};
export type Difference={field:string;system:string;erp:string};
type Verdict=Difference&{decision:"Approve"|"Reject";actor:string;at:string;reason:string;branch:string;cns:string;code:string};
export const equivalentField=(field:string)=>field==="Consignee Name Mismatch"||field==="Consignee Address Mismatch";
export function correctionKey(field:string,code:string){
  switch(field){
    case "Consignee Name Mismatch":return "consignee";
    case "Consignee Address Mismatch":return "address";
    case "Carrier Number Mismatch":return code==="1069"?"secondVehicle":"vehicle";
    case "Invoice Date Mismatch":return "invoice";
  }
}
type CorrectionKey=NonNullable<ReturnType<typeof correctionKey>>;
type Raw={headers:string[];values:string[]};
export type Evidence=Input&{dispatchSupplement?:import("./monthly-register.ts").DispatchSupplement[];meta?:import("./monthly.ts").Meta;source:Source;file:string;at:string;error?:string;raw?:Raw};
type SecondaryInfo={
  matched:boolean;sourceDate:string;podDate:string;dealerCode:string;
  carrierCode:string;carrierName:string;erpCustomer:string;sourceLines:number[];previousCodes?:string[];
};
export type Job={
  reviews?:Verdict[];
  corrections?:Partial<Record<CorrectionKey,{original:string;value:string}>>;
  secondaryInfo?:SecondaryInfo;
  erpIssued?:boolean;
  trip:string;code:string;concern:"Primary"|"Secondary";origin:"BID"|"TVPB";kind:string;tvp:string;customer:string;consignor:string;
  consignee:string;address:string;load:string;vehicle:string;quantity:number;dealer:string;city:string;group:string;
  primary:string;secondary:string;invoice:string;dispatch:string;amount:number|null;freightSource:string;pod:string;
  eligible:string;deadline:string;cns:string;created:string;time:string;updated:string;by:string;remarks:string;bill:string;
  workflow?:number;fromUnmapped?:boolean;differences?:Difference[];leg:string;provisional:boolean;issues:string[];status:string;erp:string;erpError:string;active:boolean;secondLoad:string;secondVehicle:string;
};
// For 1069 the ERP challan invoice date is the CNS date, never the original BID date.
export function cnsInvoice(j:Pick<Job,"code"|"invoice"|"created">,proposedDate=""){
  return j.code==="1069"?(j.created||proposedDate||j.invoice):j.invoice;
}
// Bulk approvals retain the same identity and equivalence safeguards as individual reviews.
export const bulkApprovalLimit=5000;
export function canApproveMismatchField(j:Job,d:Difference){
  return !!(j.active&&j.cns&&j.created&&j.erp==="Mismatch Found"&&
    equivalentField(d.field)&&norm(d.system)&&norm(d.erp)&&
    !j.differences?.some(v=>["ERP Customer Code Mismatch","CNS Number Mismatch"].includes(v.field)));
}
// Existing jobs can contain the BID load and carrier in the main fields.
// For 1069 the challan must use both values from the onward movement.
export function challanMovement(j:Pick<Job,"code"|"load"|"vehicle"|"secondLoad"|"secondVehicle">){
  return j.code==="1069"
    ? {load:j.secondLoad||"",vehicle:j.secondVehicle||""}
    : {load:j.load,vehicle:j.vehicle};
}

type Counts={total:number;inserted:number;updated:number;duplicate:number;rejected:number;ignored:number;matched:number;conflicting:number;unmatched:number};
export type Log=Counts&{source:string;file:string;actor:string;at:string;status:string;errors:string[];reason:string;filled?:number;held?:number};
export type State={work?:import("./monthly.ts").Ledger;organization?:string;version:number;settings:Settings;rows:Record<string,Evidence>;jobs:Record<string,Job>;logs:Log[]};
export const initial=():State=>({version:0,rows:{},jobs:{},logs:[],settings:{addresses:{TVPB:stockyardConsignees.TVPB.address,TVPN:stockyardConsignees.TVPN.address},customers:[],dealerGroups:[],branch:"CBBN",
  tli:["TLI","T335","Transystem Logistics International Pvt Ltd"],billed:[],notBill:[],pending:[]}});
export const businessKey=(trip:string,code:string)=>JSON.stringify([id(trip),id(code)]);
export const istDay=(ms:number)=>new Date(ms+19800000).toISOString().slice(0,10);
export function currentMonthIST(ms:number){
  return monthRange(istDay(ms).slice(0,7));
}
export function monthRange(month:string){
  const from=month+"-01";
  const first=new Date(from+"T00:00:00Z");
  const to=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).toISOString().slice(0,10);
  return {from,to};
}
export function selectedMonth(from:string,to:string){
  if(!from&&!to)return "";
  const month=from.slice(0,7);
  return dateValid(from)&&from.endsWith("-01")&&monthRange(month).to===to?month:"custom";
}
export const monthLabel=(month:string)=>fullMonths[Number(month.slice(5))-1]+" "+month.slice(0,4);
export const istTimestamp=(s:string)=>s?new Date(Date.parse(s)+19800000).toISOString().slice(0,19).replace("T"," "):"";
export const displayTime=(s:string)=>displayCell("Date & Time",istTimestamp(s));
export const hour=3600000;
export const mismatch=(j:Job)=>["Mismatch Found","Ambiguous Match","Not Found in ERP"].includes(j.erp);
export const customerName=(j:Job)=>j.concern==="Secondary"?j.secondaryInfo?.erpCustomer||j.primary:primaryErpName(j.code)||j.customer;
export const expectedConsignor=(j:Job)=>j.consignor||customerName(j);
export function billFlagStatus(flag:string,s:Settings){
  const value=id(flag);
  if(!value)return "";
  if(s.notBill.includes(value))return "Not to Bill";
  if(s.billed.includes(value))return "Bill Prepared";
  if(s.pending.includes(value))return "ERP Billing Pending";
  switch(norm(value)){
    case "BILLPREPARED":return "Bill Prepared";
    case "BILLNOTPREPARED":return "ERP Billing Pending";
    case "NOTTOBILL":return "Not to Bill";
    default:return "";
  }
}
export function billing(j:Job,s:Settings){
  if(!j.cns)return "CNS Pending";
  if(!j.bill)return "ERP Billing Pending";
  return billFlagStatus(j.bill,s)||"Unmapped flag · "+j.bill;
}


