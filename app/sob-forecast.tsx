"use client";
import {useMemo,useState} from "react";
import {Download} from "lucide-react";
import type {Snapshot} from "../lib/monthly";
import {defaultForecast,forecast2027,type ForecastAssumptions} from "../lib/sob-forecast";
import {message} from "./ui";
const format=(n:number|null)=>n===null?"—":n.toLocaleString("en-IN",{maximumFractionDigits:2});
export function SobForecast({snapshots,today}:{snapshots:Snapshot[];today:string}){
  const [assumptions,setAssumptions]=useState<ForecastAssumptions>(defaultForecast),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const model=useMemo(()=>forecast2027(snapshots,today,assumptions),[snapshots,today,assumptions]);
  const headers=["Month","Management target","Estimated SOB target","Conservative","Expected achievement","Stretch","Historical basis"];
  const total=(key:"plan"|"estimatedSobTarget"|"conservative"|"expected"|"stretch")=>model.rows.every(r=>r[key]!==null)?model.rows.reduce((n,r)=>n+(r[key]??0),0):null;
  const row=(r:typeof model.rows[number])=>[r.month,r.plan,r.estimatedSobTarget??"",r.conservative??"",r.expected??"",r.stretch??"",r.basis];
  async function exportForecast(){setBusy(true);setError("");try{
    const {workbook,download}=await import("../lib/cns-export");
    const book=await workbook([{name:"2027 Monthly Plan",header:headers,rows:model.rows.map(row)},
      {name:"2027 Quarterly Plan",header:headers,rows:[1,2,3,4].map(q=>{const items=model.rows.filter(r=>r.quarter===q);return ["Q"+q,...(["plan","estimatedSobTarget","conservative","expected","stretch"] as const).map(k=>items.every(r=>r[k]!==null)?items.reduce((n,r)=>n+(r[k]??0),0):""),items[0].basis];})},
      {name:"Planning assumptions",header:["Assumption","Value"],rows:[["Annual management target",assumptions.annualPlan],["Achievement growth %",assumptions.growthPercent],...assumptions.quarterPercent.map((v,i)=>[`Calendar Q${i+1} SOB multiplier %`,v]),["Historical basis",model.planBasis],["Forecast status","Planning estimate; not an official MSIL target"],["Conservative / stretch","90% / 110% of expected"]]},
      {name:"Closed month evidence",header:["Month","Official target","Official achievement"],rows:model.history.map(r=>[r.month,r.target,r.actual])}],Date.now());
    download(new Blob([await book.xlsx.writeBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),"MSIL_2027_Forecast.xlsx");
  }catch(e){setError(message(e));}finally{setBusy(false);}}
  return <section className="panel sob-panel cn-stack" aria-label="2027 planning forecast">
    <div className="sob-section-head"><div><h3>2027 business volume forecast</h3><small>Planning assumptions · not official MSIL allocations</small></div><button className="outline" disabled={busy} onClick={exportForecast}><Download size={15}/> Export forecast</button></div>
    <p>Uses approved, complete closed-month 2026 SOB reports for both movements. Historical quarterly seasonality is reused where available; otherwise the closed-month average is used. Quarter multipliers are editable assumptions, not inferred future SOB allocations.</p>
    <div className="sob-filter-grid"><label>Annual management target (CBU)<input type="number" min={0} max={10000000} value={assumptions.annualPlan} onChange={e=>setAssumptions(a=>({...a,annualPlan:Math.max(0,Math.min(10000000,Math.round(Number(e.target.value)||0)))}))}/></label><label>Expected volume growth (%)<input type="number" min={-100} max={500} value={assumptions.growthPercent} onChange={e=>setAssumptions(a=>({...a,growthPercent:Math.max(-100,Math.min(500,Number(e.target.value)||0))}))}/></label>{assumptions.quarterPercent.map((value,i)=><label key={i}>Calendar Q{i+1} SOB multiplier (%)<input type="number" min={0} max={500} value={value} onChange={e=>setAssumptions(a=>{const quarterPercent=[...a.quarterPercent] as ForecastAssumptions["quarterPercent"];quarterPercent[i]=Math.max(0,Math.min(500,Number(e.target.value)||0));return {...a,quarterPercent};})}/></label>)}</div>
    <small>{model.history.length} complete historical months · {model.planBasis} · conservative = 90% and stretch = 110% of expected volume</small>
    <div className="sob-table-wrap scroll"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{model.rows.map(r=><tr key={r.month}><td>{r.month}</td><td>{format(r.plan)}</td><td>{format(r.estimatedSobTarget)}</td><td>{format(r.conservative)}</td><td>{format(r.expected)}</td><td>{format(r.stretch)}</td><td>{r.basis}</td></tr>)}</tbody><tfoot><tr><td>2027 total</td>{(["plan","estimatedSobTarget","conservative","expected","stretch"] as const).map(k=><td key={k}>{format(total(k))}</td>)}<td>Planning estimate</td></tr></tfoot></table></div>
    <div className="sob-table-wrap scroll"><table><thead><tr><th>Calendar quarter</th><th>Management target</th><th>Estimated SOB target</th><th>Expected achievement</th></tr></thead><tbody>{[1,2,3,4].map(q=>{const r=model.rows.filter(v=>v.quarter===q);return <tr key={q}><td>Q{q}</td><td>{format(r.reduce((n,v)=>n+v.plan,0))}</td><td>{format(r.every(v=>v.estimatedSobTarget!==null)?r.reduce((n,v)=>n+(v.estimatedSobTarget??0),0):null)}</td><td>{format(r.every(v=>v.expected!==null)?r.reduce((n,v)=>n+(v.expected??0),0):null)}</td></tr>;})}</tbody></table></div>
    {error&&<p role="alert" className="error">{error}</p>}
  </section>;
}
