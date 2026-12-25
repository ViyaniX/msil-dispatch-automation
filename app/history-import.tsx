"use client";
import {useEffect,useMemo,useState} from "react";
import {FileUp} from "lucide-react";
import {sourceNames,displayDate} from "../lib/cns-model";
import {readMonthly,historyUpload,inPeriod,compareHistory,type Batch,type Snapshot} from "../lib/dispatch-history";
import {readExits,type ExitBatch} from "../lib/history-exit";
import {freightName,matchFreight,readFreight,eligibleFreight,tripIndex,type FreightBatch,type TripMatch,type YardSource} from "../lib/history-freight";
import {inr} from "../lib/cns-reports";
import {request} from "./cns-import";
import {message,Dialog} from "./ui";

const months=Array.from({length:9},(_,i)=>"2026-"+String(i+3).padStart(2,"0"));
const monthName=(m:string)=>new Date(m+"-01T00:00Z").toLocaleString("en-IN",{month:"long",year:"numeric",timeZone:"UTC"});
const money=(v:string)=>v?inr(Number(v)):"—";
export function FreightResults({items}:{items:TripMatch[]}){
  const [month,setMonth]=useState(""),[q,search]=useState(""),[status,choose]=useState("All"),[page,go]=useState(0),[detail,open]=useState<TripMatch>();
  const scope=items.filter(t=>!month||t.invoice.startsWith(month));
  const rows=scope.filter(t=>(status==="All"||status===t.status)&&t.trip.includes(q.trim().toUpperCase()));
  const last=Math.max(0,Math.ceil(rows.length/20)-1),p=Math.min(page,last);
  return <div className="cn-stack">
    <div className="cn-tools">
      <label>TVPFret invoice month<select value={month} onChange={e=>{setMonth(e.target.value);go(0);}}>
        <option value="">March–November 2026</option>{months.map(m=><option value={m} key={m}>{monthName(m)}</option>)}</select></label>
      <label>Find Trip No<input type="search" value={q} onChange={e=>{search(e.target.value);go(0);}}/></label>
      {["All","Matched","Review","Waiting"].map(s=><button key={s} className={status===s?"primary":"outline"} aria-pressed={status===s}
        onClick={()=>{choose(s);go(0);}}>{s} · {s==="All"?scope.length:scope.filter(t=>t.status===s).length}</button>)}
    </div>
    <details><summary>Monthly breakdown by invoice date</summary>
      <div className="scroll"><table aria-label="Monthly TVPFret totals"><thead><tr><th>Month</th><th>Trips</th><th>Matched</th><th>Review</th><th>Waiting</th></tr></thead>
        <tbody>{months.map(m=>{
          const group=items.filter(t=>t.invoice.startsWith(m));
          return <tr key={m}><td><button className="link" onClick={()=>{setMonth(m);go(0);choose("All");search("");}}>{monthName(m)}</button></td>
            <td>{group.length}</td>{["Matched","Review","Waiting"].map(s=><td key={s}>{group.filter(t=>t.status===s).length}</td>)}</tr>;
        })}</tbody></table></div>
    </details>
    <small>One row per Trip No and stockyard. Select a trip for its VINs and source details. Primary direct dealer trips use Monthly Trip Details freight.</small>
    <div className="scroll cn-table"><table aria-label="TVPFret trip comparison"><thead><tr>
      {["Trip No","Status","Source","Invoice Date","Load No","Carrier No","VINs","Primary freight","Secondary freight","Check"].map(h=><th key={h}>{h}</th>)}
    </tr></thead><tbody>{rows.slice(p*20,p*20+20).map(t=><tr key={t.yard+t.trip}>
      <td><button className="link" onClick={()=>open(t)}>{t.trip}</button></td>
      <td><span className={"badge "+(t.status==="Matched"?"positive":t.status==="Review"?"prod-red":"")}>{t.status}</span></td>
      <td>{freightName[t.yard]}</td><td>{displayDate(t.invoice)}</td><td>{t.records[0].load}</td><td>{t.records[0].vehicle}</td>
      <td>{new Set(t.records.map(r=>r.vin.trim().toUpperCase()).filter(Boolean)).size}</td>
      <td>{t.source==="BID"?money(t.amount):"—"}</td><td>{money(t.source==="TVPB"?t.amount:t.second)}</td>
      <td>{t.issues.join(", ")||t.evidence[0]?.file||"Awaiting TVPFret"}</td>
    </tr>)}</tbody></table></div>
    <div className="cn-tools between"><button className="outline" disabled={!p} onClick={()=>go(p-1)}>Previous trips</button>
      <small>{rows.length} trips · Page {p+1} of {last+1}</small><button className="outline" disabled={p===last} onClick={()=>go(p+1)}>Next trips</button></div>
    {detail&&<Dialog title={"Trip "+detail.trip+" · "+freightName[detail.yard]} close={()=>open(undefined)}>
      <div className="cn-stack"><p>{detail.issues.join(", ")||detail.status}</p>
        <h3>Monthly Trip Details</h3>
        <div className="scroll"><table><thead><tr>{["Source","Row","Trip No","Load No","Regn No","Invoice Date","VIN Number","Dealer Name","Destination City","Exclusive Group"].map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>{detail.records.map((r,i)=><tr key={i}><td>{i<detail.legacy.length?"Historical":"Monthly"}</td><td>{r.line}</td><td>{r.trip}</td><td>{r.load}</td><td>{r.vehicle}</td><td>{displayDate(r.invoice)}</td><td>{r.vin||"Missing"}</td><td>{r.dealer}</td><td>{r.city}</td><td>{r.group}</td></tr>)}</tbody></table></div>
        <h3>TVPFret evidence</h3>
        {detail.evidence.map((r,i)=><p key={i}>{r.file} · Row {r.line} · {displayDate(r.invoice)} · {r.load} · {r.vehicle} · {r.transporter} · Freight {r.amount||"missing"} {r.second&&" · Second leg "+r.second}</p>)}
      </div></Dialog>}
  </div>;
}

const labels={...sourceNames,EXIT:"TVP load exit"};
type ImportSource="EXIT"|YardSource|"IMP-01"|"IMP-02";
const sources:ImportSource[]=["IMP-01","IMP-02","IMP-03","IMP-04","IMP-05","EXIT"];
type Report=Batch|FreightBatch|ExitBatch;
function SavedReport({file,grid,close}:{file:Report;grid:string[][];close:()=>void}){
  const [search,find]=useState(""),[page,go]=useState(0);
  const headers=grid[file.header!],query=search.trim().toLowerCase();
  const rows=file.rows.filter(r=>!query||grid[r.line-1].some(c=>c.toLowerCase().includes(query)));
  return <Dialog title={file.file} close={close}><div className="cn-stack">
    <label>Search all saved columns<input type="search" value={search} onChange={e=>{find(e.target.value);go(0);}}/></label>
    <div className="scroll cn-table"><table aria-label="Saved report data">
      <thead><tr><th>Row</th>{headers.map((h,i)=><th key={i}>{h||"Column "+(i+1)}</th>)}</tr></thead>
      <tbody>{rows.slice(page*20,page*20+20).map(r=><tr key={r.line}><td>{r.line}</td>
        {headers.map((_,i)=><td key={i}>{grid[r.line-1][i]}</td>)}</tr>)}</tbody>
    </table></div>
    <div className="cn-tools between"><button className="outline" disabled={!page} onClick={()=>go(page-1)}>Previous</button>
      <small>{rows.length} rows · Page {page+1} of {Math.max(1,Math.ceil(rows.length/20))}</small>
      <button className="outline" disabled={(page+1)*20>=rows.length} onClick={()=>go(page+1)}>Next</button></div>
  </div></Dialog>;
}

export function HistoryImport({results}:{results:()=>void}){
  const [snapshot,set]=useState<Snapshot>(),[source,choose]=useState<ImportSource>("IMP-03");
  const [preview,show]=useState<Report[]>([]),[busy,wait]=useState(""),[error,fail]=useState(""),[notice,notify]=useState("");
  const [detail,open]=useState<{file:Report;grid:string[][]}>();
  const [drag,hover]=useState(false);
  useEffect(()=>{
    let live=true;
    request<Snapshot>({op:"historyRead"}).then(s=>{if(live)set(s);}).catch(e=>{if(live)fail(message(e));});
    const guard=(e:DragEvent)=>{if(e.dataTransfer?.types.includes("Files"))e.preventDefault();};
    window.addEventListener("drop",guard);window.addEventListener("dragover",guard);
    return ()=>{live=false;window.removeEventListener("drop",guard);window.removeEventListener("dragover",guard);};
  },[]);
  const index=useMemo(()=>snapshot&&tripIndex(snapshot),[snapshot]);
  const monthly=source==="IMP-01"?"BID":source==="IMP-02"?"TVPB":null;
  const files=[...snapshot?.batches||[],...snapshot?.freight||[],...snapshot?.exits||[]];
  async function read(files:File[]){
    if(!index||busy||!files.length)return;
    fail("");notify("");show([]);
    try{
      if(files.length>36)throw new Error("Choose up to 36 files at a time.");
      const list:Report[]=[];
      for(const f of files){
        wait("Reading "+(list.length+1)+" of "+files.length+" · "+f.name);
        list.push(source==="EXIT"?await readExits(f):monthly?await readMonthly(f,monthly):await readFreight(f,source as YardSource));
      }
      show(list);
    }catch(e){fail(message(e));}finally{wait("");}
  }
  async function inspect(file:Report){
    wait("Opening report…");fail("");
    try{open({file,...await request<{grid:string[][]}>({op:"historyFile",id:file.id})});}
    catch(e){fail(message(e));}finally{wait("");}
  }
  async function apply(remove?:Report){
    const action=remove?"Remove "+remove.file+" from matching?":"Save all rows from "+preview.length+" file(s) for "+labels[source]+"?";
    if(!confirm(action+" Current CNS records will stay unchanged."))return;
    wait("Updating historical comparison…");fail("");notify("");
    try{
      const result=await request<Snapshot&{added:number}>(remove?{op:"historyRemove",id:remove.id}:{op:"historyAdd",batches:preview.map(historyUpload)});
      set(result);show([]);notify(remove?"File removed from matching.":result.added+(result.added===1?" file":" files")+" saved · "+(preview.length-result.added)+" duplicate files skipped. Matches refreshed.");
    }catch(e){fail(message(e));}finally{wait("");}
  }
  if(!snapshot||!index)return error?<p role="alert">{error}</p>:<p role="status">Loading historical trips…</p>;
  const inScope=(b:Report)=>b.source==="EXIT"?b.rows.filter(r=>inPeriod(r.exit)).length:b.rows.filter(r=>inPeriod(r.invoice)).length;
  const eligible=(b:Report)=>b.source==="EXIT"?inScope(b):b.source==="BID"||b.source==="TVPB"?b.rows.filter(r=>inPeriod(r.invoice)).length:eligibleFreight(index,b as FreightBatch).length;
  const label=(b:Report)=>labels[b.source==="BID"?"IMP-01":b.source==="TVPB"?"IMP-02":b.source];
  return <>
    <section className="panel cn-stack">
      <div className="cn-tools between"><h3 className="cn-import-title"><FileUp/>March–November 2026</h3>
        <button className="outline" onClick={results} disabled={!!busy}>View monthly results</button></div>
      <p>Upload each report type separately, in any order. All rows and columns are saved privately. Matching uses Trip No, movement and stockyard against {snapshot.file} and your monthly files. Live CNS records stay unchanged.</p>
      <fieldset className="cn-stack" disabled={!!busy}>
        <label>Import source<select value={source} onChange={e=>{choose(e.target.value as ImportSource);show([]);fail("");notify("");}}>
          {sources.map(s=><option key={s} value={s}>{s} · {labels[s]}</option>)}</select></label>
        {source==="EXIT"&&<small>Use the MSIL exit report with TRIP_NUMBER, SEC_LOAD_NO, SEC_CARRIER_NO, VIN and LOAD_EXIT_DATE. Overlapping files count each dispatch once.</small>}
        <label className="cn-drop" data-dragging={drag} onDragOver={e=>{e.preventDefault();hover(true);}} onDragLeave={()=>hover(false)}
          onDrop={e=>{e.preventDefault();hover(false);void read(Array.from(e.dataTransfer.files));}}>
          <input type="file" multiple aria-label="Comparison files" className="history-picker" accept=".xlsx,.xls,.csv,.html,.htm" onChange={e=>{void read(Array.from(e.target.files||[]));e.target.value="";}}/>
          <span className="cn-drop-icon"><FileUp/></span><span className="cn-drop-copy"><strong>Drop {labels[source]} files here</strong>
            <small>First sheet · Up to 25 MB per file · One source per upload</small></span><span className="cn-browse">Browse files</span>
        </label>
        {preview.length>0&&<>
          <h3>Preview · {labels[source]}</h3>
          {preview.map((b,i)=><p key={i}>{b.file} · {b.rows.length} rows to save · {eligible(b)} {monthly||source==="EXIT"?"in period":"linked to trips now"}</p>)}
          {monthly&&<p>{compareHistory(snapshot.rows,[...snapshot.batches,...preview as Batch[]]).results.filter(x=>x.record.source===monthly&&x.status==="Matched").length} workbook rows match after this upload. Confirm the movement since both monthly reports use the same headers.</p>}
          <div className="cn-tools"><button className="primary" onClick={()=>apply()}>Save and match</button>
            <button className="outline" onClick={()=>show([])}>Cancel</button></div>
        </>}
      </fieldset>
      {busy&&<p role="status">{busy}</p>}{notice&&<p role="status" className="prod-saved">{notice}</p>}{error&&<p role="alert" className="error">{error}</p>}
    </section>
    <section className="panel cn-stack">
      <h3>Saved files ({files.length})</h3>
      {files.length?<><div className="scroll cn-table"><table aria-label="Historical imports">
        <thead><tr>{["Report","Source","Rows saved","In period","Actions"].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{files.map(b=><tr key={b.id}><td><button className="link" disabled={!!busy} onClick={()=>inspect(b)}>{b.file}</button></td>
          <td>{label(b)}</td><td>{b.rows.length}</td><td>{inScope(b)}</td>
          <td><button className="link" disabled={!!busy} onClick={()=>apply(b)}>Remove</button></td></tr>)}</tbody>
      </table></div><small>Select a file to search every column. Rows outside the reporting period stay available for inspection.</small></>:<p>No reports saved here yet. Start with Monthly Trip Details or TVPFret.</p>}
    </section>
    {detail&&<SavedReport {...detail} close={()=>open(undefined)}/>}
    {!monthly&&source!=="EXIT"&&preview.length>0&&<section className="panel cn-stack"><h3>Trip preview</h3><FreightResults key={source} items={matchFreight(index,[...snapshot.freight||[],...preview as FreightBatch[]]).filter(t=>t.yard===source)}/></section>}
  </>;
}
