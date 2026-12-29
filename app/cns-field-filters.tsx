"use client";
import {useMemo,useState} from "react";
import {compareText,valuePage} from "../lib/cns-search";
import type {Job,State} from "../lib/cns-model";
import {displayCell} from "../lib/cns-model";
import {inr,mismatchRows,type Cell} from "../lib/cns-reports";

export type Filters=Record<string,string[]>;
const comparison=["Mismatch Field","System Value","ERP Value","Mismatch Status","Review Decision"];
export function reviewRows(j:Job,active:Filters){
  return mismatchRows(j).map((row,i)=>({cells:[...row,j.reviews?.find(r=>r.field===row[4])?.decision==="Reject"?"Rejected":"Pending"],difference:j.differences![i]}))
    .filter(({cells:row})=>comparison.every((field,n)=>!active[field]?.length||active[field].includes(row[n===4?9:n+4])));
}
export function filterData(state:State|undefined,index:Map<Job,Cell[]>,headings:string[],active:Filters,selected:string,extra:string[],includeLabels=true){
  const fields=[...headings.slice(1),"Branch Code",...comparison];
  const source=new Map<string,Map<string,Set<string>>>();
  const wanted=new Set([...extra,selected,...Object.keys(active)]);
  const labels=new Set<string>();
  // The common CNS-only filter path needs no raw-evidence traversal.
  const needsRaw=includeLabels||[...wanted].some(field=>!fields.includes(field));
  if(state&&needsRaw)for(const e of Object.values(state.rows)){
    if(!e.raw)continue;
    e.raw.headers.forEach((h,i)=>{
      const label=e.source+" · "+(i+1)+" · "+h;
      if(includeLabels)labels.add(label);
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

export function FieldFilters({data,list,field,select,active,change,close}:{
  close:()=>void;
  data:ReturnType<typeof filterData>;list:Job[];field:string;select:(field:string)=>void;active:Filters;change:(filters:Filters)=>void;
}){
  const [query,search]=useState(""),[page,go]=useState(0);
  const chosen=active[field]||[];
  const values=useMemo(()=>[...new Set(list.flatMap(j=>data.read(j,field)))].sort(compareText),[list,data,field]);
  const label=(v:string)=>!v?"Blank":field==="Freight Amount"?inr(Number(v)):displayCell(field,v);
  const visible=values.filter(v=>(v+" "+label(v)).toLowerCase().includes(query.toLowerCase()));
  const {items,current,pages}=valuePage(visible,page);
  const selectedSet=new Set(chosen);
  return <section className="panel cn-stack" id="cn-filter-fields">
    <div className="between"><h3>Filter by field</h3><button className="outline" onClick={close}>Done</button></div>
    <div className="cn-tools">
      <label>Filter field<select value={field} onChange={e=>{select(e.target.value);search("");go(0);}}>
        <optgroup label="CNS and reconciliation">{data.fields.map(h=><option key={h}>{h}</option>)}</optgroup>
        <optgroup label="Imported columns">{[...data.labels].map(h=><option key={h}>{h}</option>)}</optgroup>
      </select></label>
      <label>Find values<input type="search" placeholder="Type to narrow the list" value={query} onChange={e=>{search(e.target.value);go(0);}}/></label>
      <button className="link" disabled={items.every(v=>selectedSet.has(v))}
        onClick={()=>change({...active,[field]:[...new Set([...chosen,...items])]})}>Select visible ({items.length})</button>
      <button className="link" disabled={!chosen.length} onClick={()=>change({...active,[field]:[]})}>Clear field</button>
      <small>{chosen.length} selected · {visible.length} available</small>
    </div>
    {!items.length&&<small role="status">{query?"No matching values. Try a shorter search.":"No values available for this field."}</small>}
    <div className="cn-values">{items.map(v=><label key={v}><input type="checkbox" checked={selectedSet.has(v)}
      onChange={e=>change({...active,[field]:e.target.checked?[...chosen,v]:chosen.filter(x=>x!==v)})}/>{label(v)}</label>)}</div>
    {pages>1&&<div className="cn-tools between" aria-label="Filter value pages">
      <button type="button" className="outline" disabled={!current} onClick={()=>go(current-1)}>Previous values</button>
      <small>Page {current+1} of {pages}</small>
      <button type="button" className="outline" disabled={current===pages-1} onClick={()=>go(current+1)}>Next values</button>
    </div>}
  </section>;
}
