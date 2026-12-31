import type {Snapshot,SobInput} from "./monthly.ts";
export const origins=["BID","TVPB"] as const;
export function quarter(day:string){const m=Number(day.slice(5,7));return "FY "+(Number(day.slice(0,4))-(m<4?1:0))+"–"+String(Number(day.slice(0,4))+(m<4?0:1)).slice(-2)+" · Q"+(Math.floor((m+8)%12/3)+1);}
export function monthPeriod(day:string):[string,string]{
  if(!/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day)||new Date(day+"T00:00:00Z").toISOString().slice(0,10)!==day)throw Error("Select a valid report date.");
  return [day.slice(0,7)+"-01",new Date(Date.UTC(+day.slice(0,4),+day.slice(5,7),0)).toISOString().slice(0,10)];
}
const key=(v:string)=>v.trim().toUpperCase().replace(/[^A-Z0-9]/g,"");
const num=(raw:string,field:string,line:number,whole=false)=>{
  const v=raw.trim().replace(/,/g,"").replace(/%$/,"");
  const n=Number(v);
  if(!/^\+?(?:\d+(?:\.\d+)?|\.\d+)$/.test(v)||!Number.isFinite(n)||n<0||whole&&!Number.isSafeInteger(n))throw Error("Row "+line+": invalid "+field+".");
  return n;
};
export function parseSob(grid:string[][],cluster:string,asOf:string,file:string):SobInput[]{
  if(!origins.some(v=>v===cluster))throw Error("Select the report origin.");
  const [from,to]=monthPeriod(asOf);
  const required=["GROUPCODE","SOB","REQUIRED","INVOICED","ACHIEVEMENTS"];
  const h=grid.findIndex(row=>required.every(c=>row.map(key).includes(c)));
  if(h<0)throw Error("Expected MSIL headings: GROUP CODE, SOB, REQUIRED, INVOICED, ACHIEVEMENTS.");
  const head=grid[h].map(key);
  if(required.some(k=>head.filter(c=>c===k).length!==1))throw Error("Duplicate SOB column headings.");
  const get=(row:string[],k:string)=>row[head.indexOf(k)]?.trim()||"";
  const seen=new Set<string>(),result:SobInput[]=[];
  for(let i=h+1;i<grid.length;i++){
    const row=grid[i];if(!row.some(v=>v.trim()))continue;
    const group=get(row,"GROUPCODE").toUpperCase(),route=get(row,"ROUTE");
    if(!group&&(/TOTAL/i.test(route)||row.some(v=>/^(?:GRAND |SUB )?TOTAL$/i.test(v.trim()))))continue;
    if(/^(?:GRAND |SUB )?TOTAL$/i.test(group))continue;
    if(!/^[A-Z0-9][A-Z0-9 _/-]{0,89}$/.test(group)||seen.has(group))throw Error("Row "+(i+1)+": missing, invalid or repeated group code.");
    const sobPercent=num(get(row,"SOB"),"SOB percentage",i+1);
    if(sobPercent>100)throw Error("Row "+(i+1)+": SOB must be between 0 and 100.");
    const target=num(get(row,"REQUIRED"),"required CBUs",i+1),actual=num(get(row,"ACHIEVEMENTS"),"achieved CBUs",i+1,true),invoiced=num(get(row,"INVOICED"),"invoiced CBUs",i+1,true);
    result.push({cluster,group,from,to,asOf,file,sobPercent,target,actual,invoiced,route,scope:"group"});seen.add(group);
  }
  if(!result.length||result.length>100)throw Error("The report must contain 1–100 unique dispatch groups.");
  return result;
}
// Explicit historical monthly aggregates; never invent individual-group targets or percentages.
export function parseHistoricalSob(grid:string[][],file:string):SobInput[]{
  const required=["MONTH","ORIGIN","REQUIRED","ACHIEVEMENTS"];
  const h=grid.findIndex(row=>required.every(c=>row.map(key).includes(c)));
  if(h<0)throw Error("Expected MONTH (YYYY-MM), ORIGIN, REQUIRED, ACHIEVEMENTS. Optional: ATTAINMENT.");
  const head=grid[h].map(key),result:SobInput[]=[],seen=new Set<string>();
  const get=(r:string[],k:string)=>r[head.indexOf(k)]?.trim()||"";
  for(let i=h+1;i<grid.length;i++){
    const row=grid[i];if(!row.some(v=>v.trim()))continue;
    const month=get(row,"MONTH"),origin=key(get(row,"ORIGIN")),cluster=["BID","BANGALOREBIDADI","BANGALOREE"].includes(origin)?"BID":["TVPB","BNGR"].includes(origin)?"TVPB":"";
    const [from,to]=monthPeriod(month+"-01"),k=cluster+month;
    if(!cluster||seen.has(k))throw Error("Row "+(i+1)+": invalid or repeated origin/month.");
    const target=num(get(row,"REQUIRED"),"required CBUs",i+1),actual=num(get(row,"ACHIEVEMENTS"),"achieved CBUs",i+1,true);
    const attainment=get(row,"ATTAINMENT");
    result.push({cluster,group:"ALL",scope:"origin",from,to,asOf:to,target,actual,file,...(attainment?{reportedAttainment:num(attainment,"reported attainment",i+1)}:{})});seen.add(k);
  }
  if(!result.length||result.length>100)throw Error("Provide 1–100 origin/month rows.");
  return result;
}
export function sameSob(a:SobInput,b:SobInput){
  return a.cluster===b.cluster&&a.group===b.group&&a.from===b.from&&a.to===b.to&&a.asOf===b.asOf&&a.target===b.target&&a.actual===b.actual&&a.sobPercent===b.sobPercent&&a.invoiced===b.invoiced&&(a.route||"")===(b.route||"")&&(a.scope||"group")===(b.scope||"group")&&a.reportedAttainment===b.reportedAttainment;
}
export function latestSob(entries:Snapshot[],month:string,asOf:string){
  const map=new Map<string,Snapshot>();
  for(const v of entries){
    if(!v.approved||v.from.slice(0,7)!==month||v.asOf>asOf)continue;
    const k=v.cluster+"|"+(v.scope||"group")+"|"+v.group,old=map.get(k);
    if(!old||v.asOf>old.asOf||v.asOf===old.asOf&&v.version>old.version)map.set(k,v);
  }
  const all=[...map.values()];
  // A historical origin total is a fallback, not an additional group.
  const groupOrigins=new Set(all.filter(v=>v.scope!=="origin").map(v=>v.cluster));
  return all.filter(v=>v.scope!=="origin"||!groupOrigins.has(v.cluster)).sort((a,b)=>a.cluster.localeCompare(b.cluster)||a.group.localeCompare(b.group));
}
export function sobRevisions(entries:Snapshot[]){
  const last=new Map<string,Snapshot>();
  const result:{snapshot:Snapshot;previous?:number;quarter:string}[]=[];
  for(const v of [...entries].filter(v=>v.approved&&v.sobPercent!==undefined).sort((a,b)=>a.asOf.localeCompare(b.asOf)||a.version-b.version)){
    const k=v.cluster+"|"+v.group,old=last.get(k);
    if(!old||old.sobPercent!==v.sobPercent||quarter(old.asOf)!==quarter(v.asOf))result.push({snapshot:v,previous:old?.sobPercent,quarter:quarter(v.asOf)});
    last.set(k,v);
  }
  return result.reverse();
}

