import type {Snapshot} from "./monthly.ts";
import {latestSob,sobRevisions} from "./sob.ts";

export type SobPeriod="month"|"quarter"|"fy";
export type SobQuery={month:string;asOf:string;period:SobPeriod;origin:string;group:string};
export type SobDispatch={cluster:string;group:string;dispatch:string;confirmed:boolean;status:string;missing:boolean};
export type SobTotals={target:number;actual:number;confirmed:number;provisional:number;reports:number};
const initialTotals=():SobTotals=>({target:0,actual:0,confirmed:0,provisional:0,reports:0});
const add=(a:SobTotals,b:SobTotals):SobTotals=>({target:a.target+b.target,actual:a.actual+b.actual,confirmed:a.confirmed+b.confirmed,provisional:a.provisional+b.provisional,reports:a.reports+b.reports});
const matches=(v:{cluster:string;group:string},q:SobQuery)=>(!q.origin||v.cluster===q.origin)&&(!q.group||v.group===q.group);
export function sobFiscalYear(month:string){return Number(month.slice(0,4))-(Number(month.slice(5,7))<4?1:0);}
export function sobFiscalMonths(year:number){return Array.from({length:12},(_,i)=>new Date(Date.UTC(year,i+3,1)).toISOString().slice(0,7));}
export function sobQuarterNumber(month:string){return Math.floor((Number(month.slice(5,7))+8)%12/3)+1;}
export function sobPeriods(query:SobQuery){
  const all=sobFiscalMonths(sobFiscalYear(query.month)).filter(m=>m<=query.asOf.slice(0,7));
  const selected=all.filter(m=>query.period==="fy"?m<=query.month:query.period==="quarter"?sobQuarterNumber(m)===sobQuarterNumber(query.month):m===query.month);
  return {all,selected};
}
export function ratio(target:number,actual:number){return target>0?actual/target*100:undefined;}
export function performance(target:number,actual:number){return !target?"no-target":actual>=target?"met":"short";}
const validDispatch=(v:string)=>/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);
export function buildSobView(entries:Snapshot[],dispatch: SobDispatch[],query:SobQuery){
  const periods=sobPeriods(query),selectedMonths=new Set(periods.selected);
  const approved=entries.filter(v=>v.approved&&v.asOf<=query.asOf&&matches(v,query));
  const groups=[...new Set([...entries.filter(v=>v.approved&&v.scope!=="origin"&&(!query.origin||v.cluster===query.origin)).map(v=>v.group),...dispatch.filter(v=>!query.origin||v.cluster===query.origin).map(v=>v.group)].filter(Boolean))].sort();
  const selectedOrigins=(query.origin?[query.origin]:["BID","TVPB"]).filter(c=>!query.group||entries.some(s=>s.cluster===c&&s.scope!=="origin"&&s.group===query.group)||dispatch.some(s=>s.cluster===c&&s.group===query.group));
  const dated=dispatch.filter(v=>matches(v,query)&&validDispatch(v.dispatch)&&v.dispatch<=query.asOf&&(v.confirmed||v.status==="Provisional"&&!v.missing));
  const byMonth=new Map<string,SobDispatch[]>();
  for(const v of dated){const key=v.dispatch.slice(0,7);const rows=byMonth.get(key);if(rows)rows.push(v);else byMonth.set(key,[v]);}
  function count(m:string,cluster?:string,group?:string,cutoff=query.asOf){
    const rows=(byMonth.get(m)||[]).filter(v=>(!cluster||v.cluster===cluster)&&(!group||v.group===group)&&v.dispatch<=cutoff);
    return {confirmed:rows.filter(v=>v.confirmed).length,provisional:rows.filter(v=>!v.confirmed&&v.status==="Provisional").length};
  }
  const reportsByMonth=new Map<string,Snapshot[]>();
  for(const entry of approved){
    const month=entry.from.slice(0,7);
    const rows=reportsByMonth.get(month);
    if(rows)rows.push(entry);else reportsByMonth.set(month,[entry]);
  }
  const monthly=periods.all.map(m=>{
    // Reports are cumulative month-to-date: choose the latest approved snapshot, never sum daily uploads.
    const rows=latestSob(reportsByMonth.get(m)||[],m,query.asOf);
    const totals=rows.reduce((a,v)=>({...a,target:a.target+v.target,actual:a.actual+v.actual,reports:a.reports+1}),{...initialTotals(),...count(m)});
    const origins=selectedOrigins.map(cluster=>{
      const snapshots=rows.filter(v=>v.cluster===cluster);
      return {cluster,rows:snapshots,...snapshots.reduce((a,v)=>({...a,target:a.target+v.target,actual:a.actual+v.actual,reports:a.reports+1}),{...initialTotals(),...count(m,cluster)})};
    });
    return {m,rows,origins,...totals,selected:selectedMonths.has(m),covered:origins.filter(v=>v.reports).length,expected:origins.length};
  });
  const selected=monthly.filter(v=>v.selected),totals=selected.reduce(add,initialTotals());
  const origins=selectedOrigins.map(cluster=>{
    const items=selected.flatMap(v=>v.origins.filter(o=>o.cluster===cluster));
    return {cluster,...items.reduce(add,initialTotals()),covered:items.filter(v=>v.reports).length,expected:items.length};
  });
  const details=selected.flatMap(m=>m.rows.map(snapshot=>({snapshot,...count(m.m,snapshot.cluster,snapshot.scope==="origin"?undefined:snapshot.group,snapshot.asOf)})));
  const history=approved.filter(v=>selectedMonths.has(v.from.slice(0,7))).sort((a,b)=>b.asOf.localeCompare(a.asOf)||b.version-a.version);
  const revisions=sobRevisions(approved).filter(v=>selectedMonths.has(v.snapshot.from.slice(0,7)));
  const coverage={covered:selected.reduce((n,m)=>n+m.covered,0),expected:selected.reduce((n,m)=>n+m.expected,0)};
  return {monthly,selected,totals,origins,details,history,revisions,groups,coverage};
}

