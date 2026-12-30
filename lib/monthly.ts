import {businessKey,dateValid,id,istDay,norm,type Evidence,type Fields,type Job,type State} from "./cns-model.ts";
import {latestSob} from "./sob.ts";
import type {Sheet} from "./cns-reports.ts";

export type Meta={archiveRef?:string;recordedDispatch?:string;id:string;batch:string;period:string;version:number;confirmed:boolean;manual:boolean;
  createdBy:string;updatedBy:string;updatedAt:string;hold?:boolean;removed?:boolean;merged?:string[]};
type Decision="pending"|"under_review"|"approved"|"corrected"|"rejected"|"resolved";
export type Review={kind:"review";id:string;key:string;batch:string;line:number;field:string;before:string;incoming:string;
  raw:string;reason:string;status:Decision;note:string;actor:string;at:string;version:number;decision?:Decision;value?:string};
type Batch={kind:"batch";id:string;hash:string;period:string;source:string;file:string;actor:string;at:string;
  version:number;rolledBack?:string;count:number};
export type Snapshot={kind:"sob";id:string;cluster:string;group:string;from:string;to:string;asOf:string;target:number;actual:number;
  file:string;actor:string;at:string;version:number;approved:boolean;sobPercent?:number;invoiced?:number;route?:string;scope?:"origin"|"group";reportedAttainment?:number};
export type SobInput=Pick<Snapshot,"cluster"|"group"|"from"|"to"|"asOf"|"target"|"actual"|"file"|"sobPercent"|"invoiced"|"route"|"scope"|"reportedAttainment">;
export type Ledger=Record<string,Batch|Review|Snapshot|import('./dispatch-cns.ts').CnsDecision>;
export type Action={period?:string;selection?:{key:string;version:number}[];patch?:Fields;reviewId?:string;decision?:Decision;
  value?:string;batch?:string;snapshot?:SobInput;snapshots?:SobInput[]};
export const isMonthly=(source:string)=>source==="IMP-01"||source==="IMP-02";
export const clusterOf=(e:Evidence)=>e.source==="IMP-01"?"BID":"TVPB";
export const validVin=(v:string)=>/^[A-Z0-9]{2,35}$/.test(id(v))&&!/^(?:NA|NULL|UNKNOWN|0+)$/.test(id(v));
export const periodOf=(s:string)=>dateValid(s)?s.slice(0,7):"";
export const fiscal=(m:string)=>/^(20\d\d)-(0[1-9]|1[0-2])$/.test(m)?Number(m.slice(0,4))-Number(+m.slice(5)<4):0;
export const fyMonths=(y:number)=>Array.from({length:12},(_,i)=>new Date(Date.UTC(y,i+3,1)).toISOString().slice(0,7));
export const fyName=(year:number)=>year?year+"–"+String(year+1).slice(-2):"Unknown";
export const issuesOf=(s:State)=>Object.values(s.work||{}).filter((r):r is Review=>r.kind==="review");
export const batchesOf=(s:State)=>Object.values(s.work||{}).filter((r):r is Batch=>r.kind==="batch");
function subtype(cluster:string,group:string,known:string[]=[]){
  if(cluster==="BID"&&["TVPN","TVPB"].includes(group))return "Stockyard";
  return [...known,...(cluster==="BID"?["GUJ","KT","PUNE"]:["KERL","KRNT"])].includes(group)?"Dealer":"Review";
}
export function register(s:State){
  const jobs=new Map<string,Job[]>(),counts=new Map<string,number>(),open=new Set(issuesOf(s).filter(r=>r.status!=="resolved").map(r=>r.key));
  for(const j of Object.values(s.jobs))if(j.active){
    const k=businessKey(j.origin,j.trip);
    if(!jobs.has(k))jobs.set(k,[]);
    jobs.get(k)!.push(j);
  }
  const rows=Object.entries(s.rows).filter(([,e])=>isMonthly(e.source)&&!e.meta?.removed);
  for(const [,e] of rows)if(validVin(e.fields.vin)&&!e.meta?.hold){
    const k=businessKey(e.source,e.fields.vin);
    counts.set(k,(counts.get(k)||0)+1);
  }
  return rows.map(([key,e])=>{
    const f=e.fields,m=e.meta,cluster=clusterOf(e),vin=id(f.vin),trip=id(f.trip);
    const linked=m?.hold?[]:jobs.get(businessKey(cluster,trip))||[];
    const main=linked.find(j=>j.code!=="1069");
    const dispatch=f.dispatch||m?.recordedDispatch||(!m&&main&&!main.provisional&&cluster==="BID"?main.dispatch:"")||(cluster==="TVPB"&&main?.secondaryInfo?.matched&&dateValid(main.dispatch)?main.dispatch:"")||(cluster==="BID"?f.invoice:"")||"";
    const month=periodOf(dispatch)||periodOf(f.invoice)||m?.period||"";
    const missing=!validVin(vin),duplicate=(counts.get(businessKey(e.source,vin))||0)>1;
    const confirmed=!!(dateValid(dispatch)&&(m?m.confirmed:!!f.dispatch||cluster==="BID"&&main&&!main.provisional)&&!missing&&!duplicate&&!m?.hold);
    const type=subtype(cluster,f.group||"",s.settings.dealerGroups);
    const conflict=!!(open.has(key)||m?.hold||duplicate||missing||type==="Review"||linked.some(j=>j.erp==="Mismatch Found"));
    const issued=linked.length>0&&linked.every(j=>j.cns&&j.created);
    const available=confirmed&&!conflict&&issued&&linked.every(j=>j.erp==="Matched"&&j.amount!==null);
    return {key,e,linked,organization:s.organization||"Local TLI",fy:fyName(fiscal(month)),month,cluster,source:cluster,
      group:f.group||"",subtype:type,dispatch,invoice:f.invoice||"",vin,trip,load:f.load||"",vehicle:f.vehicle||"",
      dealer:f.dealer||"",city:f.city||"",engine:f.engine||"",model:f.model||"",production:f.production||"",
      consignee:f.consignee||main?.consignee||"",consignor:f.consignor||main?.consignor||"",remarks:f.remarks||main?.remarks||"",
      freight:f.tripFreight||"",secondaryFreight:f.secondaryFreight||"",delivery:f.delivery||"",exception:f.exception||"",
      cns:linked.map(j=>j.cns).filter(Boolean).join(", "),created:linked.map(j=>j.created).filter(Boolean).join(", "),
      confirmed,missing,conflict,issued,actual:confirmed?1:0,
      status:m?.hold?"On hold":confirmed?"Dispatched":dispatch?"Provisional":"Awaiting dispatch",
      confirmation:confirmed?"Confirmed":"Pending",invoiceStatus:dateValid(f.invoice)?"Invoiced":"Pending",
      cnsStatus:issued?"Confirmed":"Pending",review:conflict?"Review":"Clear",billing:available?"Ready":"Pending",
      edit:m?.manual?"Manual":"Imported",batch:m?.batch||"Legacy",file:e.file,line:e.line,period:m?.period||"",
      version:m?.version||0,createdAt:e.at,updatedAt:m?.updatedAt||e.at,createdBy:m?.createdBy||"",updatedBy:m?.updatedBy||""};
  });
}
export type RecordRow=ReturnType<typeof register>[number];
export function totals(rows:RecordRow[]){
  const actual=rows.filter(r=>r.confirmed).length,issued=rows.filter(r=>r.issued).length;
  return {rows:rows.length,actual,provisional:rows.filter(r=>r.status==="Provisional").length,pending:rows.length-actual,
    issued,pendingCns:rows.length-issued,missing:rows.filter(r=>r.missing).length,review:rows.filter(r=>r.conflict).length};
}
export const metrics={rows:"Rows",actual:"Confirmed CBUs",provisional:"Provisional",pending:"Pending confirmation",issued:"CNS confirmed",pendingCns:"CNS pending",missing:"Missing / invalid VIN",review:"Review"};
export function official(entries:Snapshot[],from:string,to:string,asOf:string){
  const items=latestSob(entries.filter(v=>v.from===from&&v.to===to),from.slice(0,7),asOf);
  if(!items.length)return null;
  const target=items.reduce((n,r)=>n+r.target,0),actual=items.reduce((n,r)=>n+r.actual,0);
  return {target,actual,variance:actual-target,attainment:target?actual*100/target:null,groups:items.length};
}
export const columns={month:"Dispatch / provisional month",fy:"FY",cluster:"Origin",group:"Exclusive Group",subtype:"Subtype",trip:"Trip No",load:"Load No",vehicle:"Carrier No",vin:"VIN Number",dispatch:"Dispatch Date",invoice:"Invoice Date",status:"Dispatch status",confirmation:"Confirmation",actual:"Confirmed CBUs",cns:"CNS Number",created:"CNS Date(s)",cnsStatus:"CNS status",review:"Mismatch",dealer:"Dealer Name",city:"Destination City",billing:"Billing readiness",invoiceStatus:"Invoice status",engine:"Engine No",model:"Sales Model",production:"Production Model",consignee:"Consignee",consignor:"Consigner",remarks:"Remarks",freight:"TRIP FREIGHT",secondaryFreight:"SEC_TPT_FRET",delivery:"Delivery",exception:"Exception",edit:"Edit status",batch:"Batch",period:"Import period",file:"Source file",line:"Source row",version:"Version",createdBy:"Created by",updatedBy:"Updated by",createdAt:"Created at",updatedAt:"Updated at",organization:"Organization"};
export type Column=keyof typeof columns;
export const columnKeys=Object.keys(columns) as Column[];
const safe=(s:string|number)=>typeof s==="string"&&/^\s*[=+@-]/.test(s)?"'"+s:s;
export function registerSheet(rows:RecordRow[],name="Dispatch register"):Sheet{
  return {name,header:["S.No",...Object.values(columns)],rows:rows.map((r,i)=>[i+1,...columnKeys.map(k=>safe(r[k]))])};
}
export function summarySheet(groups:[string,RecordRow[]][],name="Monthly MIS"):Sheet{
  return {name,header:["Period / movement",...Object.values(metrics)],rows:groups.map(([label,rows])=>[safe(label),...Object.values(totals(rows))])};
}
export function ranges(day=istDay(Date.now())){
  const d=new Date(day+"T00:00:00Z"),first=new Date(d);
  first.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
  return {Daily:day,Weekly:first.toISOString().slice(0,10),MTD:day.slice(0,7)+"-01",YTD:day.slice(0,4)+"-01",FY:fiscal(day.slice(0,7))+"-04-01"};
}
export const sourceCode=(s:string)=>["BID","BANGALOREE"].includes(norm(s))?"BID":["TVPB","BNGR"].includes(norm(s))?"TVPB":"";

