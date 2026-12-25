import {useMemo,useState} from "react";
import {displayCell,sourceNames,type Source,type State} from "../lib/cns-model";
import {sourceSheets} from "../lib/cns-reports";
import type {Save} from "./cns-import";
import {message} from "./ui";

export function SourceData({state,save,source}:{state:State;save:Save;source:Source}){
  const [q,search]=useState(""),[page,go]=useState(0),[scope,change]=useState("All");
  const [chosen,choose]=useState<string[]>([]),[busy,wait]=useState(false),[err,fail]=useState("");
  const rows=useMemo(()=>Object.entries(state.rows).filter(([,r])=>r.source===source&&!r.meta?.removed),[state,source]);
  const selected=new Set(chosen);
  const filtered=rows.filter(([,r])=>!q||(r.raw?.values??Object.values(r.fields)).join(" ").toLowerCase().includes(q.toLowerCase()));
  const subset=scope==="Selected"?rows.filter(([k])=>selected.has(k)):scope==="Filtered"?filtered:rows;
  const chunk=filtered.slice(page*20,page*20+20);
  async function exportRows(){
    wait(true);fail("");
    try{
      const {download,workbook}=await import("../lib/cns-export");
      const file="Final Imported Data "+source+".xlsx";
      const book=await workbook(sourceSheets(subset.map(([,r])=>r)),Date.now());
      const buffer=await book.xlsx.writeBuffer();
      await save({op:"export",file,reason:scope+" · "+subset.length+" rows"});
      download(new Blob([buffer]),file);
    }catch(e){fail(message(e));}finally{wait(false);}
  }
  return <section className="panel cn-stack">
    <h3>Final Imported Data · {sourceNames[source]} ({rows.length})</h3>
    {!rows.length?<small>No records imported.</small>:<>
      <div className="cn-tools"><input aria-label="Search source" placeholder="Search original values" type="search" value={q} onChange={e=>{search(e.target.value);go(0);}}/>
      <select aria-label="Source scope" value={scope} onChange={e=>change(e.target.value)}><option>All</option><option>Filtered</option><option>Selected</option></select>
      <button className="outline" disabled={!subset.length||busy} onClick={exportRows}>Export source Excel ({subset.length})</button></div>
      {err&&<p role="alert" className="error">{err}</p>}
      {chunk.some(([,r])=>!r.raw)&&<p>Original columns unavailable for some records.</p>}
      <div className="scroll cn-table"><table>{chunk.map(([key,r],i)=>{
        const labels=r.raw?.headers??Object.keys(r.fields);
        const prev=chunk[i-1]?.[1];
        const head=!prev||JSON.stringify(prev.raw?.headers??Object.keys(prev.fields))!==JSON.stringify(labels);
        return <tbody key={key}>{head&&<tr><th>Row</th>{labels.map((h,c)=><th key={c}>{h}</th>)}</tr>}
          <tr><td title={r.file}><input type="checkbox" aria-label={"Select source row "+r.line} checked={selected.has(key)} onChange={e=>choose(e.target.checked?[...chosen,key]:chosen.filter(k=>k!==key))}/> {r.line}{r.error&&<small className="error"> · {r.error}</small>}</td>
          {(r.raw?.values??Object.values(r.fields)).map((v,c)=><td key={c} title={v}>{displayCell(labels[c]||"",v)}</td>)}</tr></tbody>;
      })}</table></div>
      <div className="between"><button disabled={!page} className="outline" onClick={()=>go(page-1)}>Previous</button><span>{filtered.length} rows · Page {page+1}</span><button disabled={(page+1)*20>=filtered.length} className="outline" onClick={()=>go(page+1)}>Next</button></div>
    </>}
  </section>;
}
