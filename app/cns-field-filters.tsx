"use client";
import {useState} from "react";
import type {Job,State} from "../lib/cns-model";
import {displayCell} from "../lib/cns-model";
import {inr,mismatchRows,type Cell} from "../lib/cns-reports";

export type Filters=Record<string,string[]>;
const comparison=["Mismatch Field","System Value","ERP Value","Mismatch Status","Review Decision"];
export function reviewRows(j:Job,active:Filters){
  return mismatchRows(j).map((row,i)=>({cells:[...row,j.reviews?.find(r=>r.field===row[4])?.decision==="Reject"?"Rejected":"Pending"],difference:j.differences![i]}))
    .filter(({cells:row})=>comparison.every((field,n)=>!active[field]?.length||active[field].includes(row[n===4?9:n+4])));
}
export function filterData(state:State|undefined,index:Map<Job,Cell[]>,headings:string[],active:Filters,selected:string,extra:string[]){
  const fields=[...headings.slice(1),"Branch Code",...comparison];
  const source=new Map<string,Map<string,Set<string>>>();
  const wanted=new Set([...extra,selected,...Object.keys(active)]);
  const labels=new Set<string>();
  if(state)for(const e of Object.values(state.rows)){
    if(!e.raw)continue;
    e.raw.headers.forEach((h,i)=>{
      const label=e.source+" · "+(i+1)+" · "+h;
      labels.add(label);
      if(!wanted.has(label))return;
      const trip=e.fields.trip;
      if(!source.has(trip))source.set(trip,new Map());
      const values=source.get(trip)!;
      if(!values.has(label))values.set(label,new Set());
      values.get(label)!.add(displayCell(h,e.raw!.values[i]||""));
    });
  }
  function read(j:Job,field:string){
    if(field==="Branch Code")return [state?.settings.branch||""];
    const k=headings.indexOf(field);
    if(k>=0)return [String(index.get(j)![k])];
    if(comparison.includes(field)){
      const n=comparison.indexOf(field);
      return reviewRows(j,{}).map(({cells})=>cells[n===4?9:n+4]);
    }
    return [...source.get(j.trip)?.get(field)??[""]];
  }
  const ordinary=Object.entries(active).filter(([field,v])=>v.length&&!comparison.includes(field));
  const compare=comparison.some(f=>active[f]?.length);
  return {fields,labels,source,read,matches:(j:Job)=>
    ordinary.every(([field,arr])=>read(j,field).some(v=>arr.includes(v)))&&(!compare||reviewRows(j,active).length>0)};
}

export function FieldFilters({data,list,field,select,active,change}:{
  data:ReturnType<typeof filterData>;list:Job[];field:string;select:(field:string)=>void;active:Filters;change:(filters:Filters)=>void;
}){
  const [query,search]=useState("");
  const chosen=active[field]||[];
  const values=[...new Set(list.flatMap(j=>data.read(j,field)))].sort((a,b)=>a.localeCompare(b,"en",{numeric:true}));
  const label=(v:string)=>!v?"Blank":field==="Freight Amount"?inr(Number(v)):displayCell(field,v);
  const visible=values.filter(v=>(v+" "+label(v)).toLowerCase().includes(query.toLowerCase()));
  return <section className="panel cn-stack" id="cn-filter-fields">
    <div className="cn-tools">
      <label>Filter field<select value={field} onChange={e=>{select(e.target.value);search("");}}>
        <optgroup label="CNS and reconciliation">{data.fields.map(h=><option key={h}>{h}</option>)}</optgroup>
        <optgroup label="Imported columns">{[...data.labels].map(h=><option key={h}>{h}</option>)}</optgroup>
      </select></label>
      <label>Find values<input type="search" value={query} onChange={e=>search(e.target.value)}/></label>
      <button className="link" disabled={!chosen.length} onClick={()=>change({...active,[field]:[]})}>Clear field</button>
      <small>{chosen.length} selected · {visible.length} available</small>
    </div>
    <div className="cn-values">{visible.map(v=><label key={v}><input type="checkbox" checked={chosen.includes(v)}
      onChange={e=>change({...active,[field]:e.target.checked?[...chosen,v]:chosen.filter(x=>x!==v)})}/>{label(v)}</label>)}</div>
  </section>;
}
