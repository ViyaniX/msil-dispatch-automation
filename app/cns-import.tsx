import {useEffect,useRef,useState} from "react";
import {CloudUpload,FileSpreadsheet,FileUp,FolderOpen,RefreshCw,X} from "lucide-react";
import {SobImport} from "./sob-workspace";
import {SourceData} from "./cns-sources";
import {recentImportQuality} from "../lib/cns-workflow-insights";
import type {Snapshot} from "../lib/dispatch-history";
import {exitLookup} from "../lib/history-exit";
import {hosted} from "./ui";
import {ImportStats} from "./monthly-forms";
import {limits} from "../lib/cns-limits";
import {dataRows,readPortalFile} from "../lib/msil-file";
import {displayCell,displayDate,fields,mapping,sourceNames,type Source,type State,type Settings,type Log,type Job} from "../lib/cns-model";
import {canEdit,canImport,type Rights,type Change,type Command} from "../lib/cns-command";
import type {ErpProposal} from "../lib/cns-verify";
import {api,message} from "./ui";
import type {TripLinks} from "../lib/types";
type Operator={member:string;name:string;create:boolean;update:boolean};
export type Workspace={mailNotice?:string;state:State;rights:Rights};
export type Save=(c:Command)=>Promise<void>;
export const request=<T,>(c:object)=>api<T>("workspace",{action:"cns",...c});
type Preview={log:Log;changes:Change[];total:number;cmd:Command;proposals?:ErpProposal[]};
function ErpPreview({items,log}:{items:ErpProposal[];log:Log}){
  const [review,showReview]=useState(false),[page,go]=useState(0);
  const list=review?items.filter(item=>item.reason):items;
  const start=page*25;
  return <section className="cn-stack" aria-label="ERP CNS updates">
    <div className="cn-tools">
      <strong>{log.filled} pending CNS {log.filled===1?"entry":"entries"} to fill</strong>
      <span>{log.held} held for review</span>
      {!!log.held&&<label><span><input type="checkbox" checked={review} onChange={e=>{showReview(e.target.checked);go(0);}}/> Show only held entries</span></label>}
    </div>
    <div className="scroll cn-table"><table aria-label="Proposed CNS updates">
      <thead><tr>{["ERP row","Trip No","Customer code","CNS number","CNS date","Import decision"].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{list.slice(start,start+25).map(item=><tr key={item.line}>
        <td>{item.line}</td><td>{item.trip}</td><td>{item.code||"—"}</td><td>{item.cns||"—"}</td>
        <td>{displayDate(item.created)||"—"}</td><td>{item.reason?<span>Held · {item.reason}</span>:<span className="badge positive">Fill and reconcile</span>}
          {item.differences.map(field=><div key={field}><small>{field}</small></div>)}</td>
      </tr>)}</tbody>
    </table></div>
    {list.length>25&&<div className="between">
      <button className="outline" disabled={!page} onClick={()=>go(page-1)}>Previous</button>
      <small>{start+1}–{Math.min(start+25,list.length)} of {list.length}</small>
      <button className="outline" disabled={start+25>=list.length} onClick={()=>go(page+1)}>Next</button>
    </div>}
  </section>;
}
function Counts({log:l}:{log:Log}){
  const stats=[["Rows read",l.total],["New",l.inserted],["Updated",l.updated],["Unchanged",l.duplicate],["Skipped",l.ignored],["Conflicts",l.conflicting],["Invalid",l.rejected]] as const;
  return <div><dl className="preview-counts">{stats.map(([label,count])=>
    <div key={label} className={count&&(label==="Invalid"||label==="Conflicts")?"issue":undefined}>
      <dt>{label}</dt><dd>{count.toLocaleString("en-IN")}</dd>
    </div>)}</dl>
    {l.source==="IMP-06"&&<p>ERP reconciliation across saved CNS records · {l.matched} matched · {l.unmatched} unmatched</p>}
    {!!l.errors.length&&<details open><summary>{l.errors.length} issues</summary><div className="cn-issues">{l.errors.map((e,i)=><div key={i}>{e}</div>)}</div></details>}</div>;
}
export function ImportCentre({state,rights,save,monthlyOnly=false,initialSob=false}:{state:State;rights:Rights;save:Save;monthlyOnly?:boolean;initialSob?:boolean}){
  const [sobMode,selectSob]=useState(initialSob);
  const [stagedRows,setStagedRows]=useState<{line:number;merged:string[]}[]>([]);
  const picker=useRef<HTMLInputElement>(null);
  const review=useRef<HTMLDivElement>(null);
  const [source,choose]=useState<Source>(monthlyOnly||canImport(rights,"IMP-01")?"IMP-01":"IMP-06");
  const [grid,setGrid]=useState<string[][]>([]),[index,header]=useState(0),[map,setMap]=useState<Record<string,number>>({});
  const [name,file]=useState(""),[preview,show]=useState<Preview>(),[error,fail]=useState(""),[busy,wait]=useState("");
  const [text,paste]=useState(""),[trip,find]=useState("");
  const [dragging,setDragging]=useState(false);
  const monthly=source==="IMP-01"||source==="IMP-02";
  const erp=source==="IMP-06";
  const noChanges=preview?.total===0&&!preview.log.conflicting&&!preview.log.rejected;
  const enabled=canImport(rights,source);
  const quality=recentImportQuality(state.logs,source,name);
  useEffect(()=>{
    // A missed file drop must not navigate away from an import in progress.
    function preventOpen(event:DragEvent){
      if(event.dataTransfer?.types.includes("Files"))event.preventDefault();
    }
    window.addEventListener("dragover",preventOpen);
    window.addEventListener("drop",preventOpen);
    return ()=>{
      window.removeEventListener("dragover",preventOpen);
      window.removeEventListener("drop",preventOpen);
    };
  },[]);
  useEffect(()=>{
    if(preview)review.current?.scrollIntoView({block:"nearest"});
  },[preview]);
  function reset(){setStagedRows([]);if(picker.current)picker.current.value="";setGrid([]);show(undefined);file("");fail("");paste("");}
  function detect(g:string[][],i:number){
    header(i);show(undefined);setMap(mapping(source,g[i]));
  }
  async function read(input:File|string){
    if(typeof input==="string"&&picker.current)picker.current.value="";
    setStagedRows([]);wait("Reading headers…");fail("");show(undefined);setGrid([]);file("");
    try{
      if(typeof input!=="string"&&!/\.(xlsx?|csv|html?)$/i.test(input.name))throw new Error("Select XLS, XLSX, HTML or CSV.");
      const g=await readPortalFile(input,n=>wait("Reading report · "+n.toLocaleString("en-US")+" rows…"));
      const scores=g.slice(0,25).map(row=>Object.values(mapping(source,row)).filter(n=>n>=0).length);
      setGrid(g);detect(g,scores.indexOf(Math.max(...scores)));file(typeof input==="string"?"Pasted report":input.name);
    }catch(e){if(picker.current)picker.current.value="";fail(message(e));}finally{wait("");}
  }
  async function existing(){
    const labels=["Trip No","Load No","VIN Number","Regn No","Invoice Date","Dispatch Date","Dealer Name","Destination City","Exclusive Group","Engine No","Sales Model","Consignor Name"];
    const keys=["Trip No","Load No","VIN_Number","Carrier_No","Invoice_Date","Dispatch_Date","Dealer_Name","Destination_City","Exclusive Group","Engine No","Sales_Model","Consigner"];
    if(picker.current)picker.current.value="";
    setStagedRows([]);wait("Checking approved monthly trips…");fail("");show(undefined);setGrid([]);
    try{
      const {records:selected,matches}=await request<TripLinks>({op:"links",origin:source==="IMP-01"?"BID":"TVPB",trip});
      if(!selected.length)throw new Error("No matching historical dispatch trip in this origin.");
      if(matches.length>1)throw new Error("Trip number occurs in multiple approved months. Review the original report first.");
      const body=selected.map(r=>keys.map(k=>String(r[k]??"")));
      let note="";
      if(matches.length){
        const {id,values:v,work}=matches[0];
        const w={invoice:work?.invoice||"",dispatch:work?.dispatch||"",dealer:work?.dealer||v[6]||"",
          destination:work?.destination||v[5]||"",onwardTpt:work?.onwardTpt||v[9]||""};
        labels.push("Destination Type","TRIP FREIGHT","Second Leg Transporter");
        for(const cells of body){
          for(const [col,value] of [[1,v[2]],[3,v[0]],[4,v[10]||w.invoice],[5,w.dispatch],[6,w.dealer]] as const){
            if(!value)continue;
            if(cells[col]&&cells[col].trim().toUpperCase()!==value.trim().toUpperCase())throw new Error("Approved trip differs from dispatch "+labels[col]+". Review the source before import.");
            cells[col]=value;
          }
          cells.push(w.destination,v[4]||"",w.onwardTpt);
        }
        note=" · Monthly report #"+id;
      }
      const g=[labels,...body];
      file("Dispatch register · "+trip+note);setGrid(g);detect(g,0);
    }catch(e){fail(message(e));}finally{wait("");}
  }
  async function stagedReport(){
    wait("Loading staged dispatch rows…");reset();
    try{
      const staged=await request<Snapshot>({op:"historyRead"});
      const origin=source==="IMP-01"?"BID":"TVPB";
      const lookup=exitLookup(staged,state.settings.tli);
      const rows=staged.rows.filter(r=>r.source===origin).map(r=>({r,exit:origin==="TVPB"?lookup(r).date:""}));
      if(!rows.length)throw new Error("No staged records for this source. Check the origin or upload a report.");
      const names=["Trip No","VIN Number","Load No","Regn No","Invoice Date","Exclusive Group","Dealer Name","Destination City","Sales Model","Engine No","Consigner","Consignee","Remarks","Dispatch Date","CNS Number","CNS Date","SEC_TPT_FRET","Staged Dispatch Date","Original worksheet row"];
      const g=[names,...rows.map(({r,exit})=>[r.trip,r.vin,r.load,r.vehicle,r.invoice,r.group,r.dealer,r.city,r.model,r.engine,r.consigner,r.consignee,r.remarks,exit||r.dispatch,r.cns,r.created,r.freight,r.dispatch,String(r.line)].map(v=>String(v||"")))];
      setGrid(g);detect(g,0);file(staged.file+" · "+origin);
      setStagedRows(rows.map(({r})=>({line:r.line,merged:Object.keys(r.merged||{}).filter(k=>k in fields[source])})));
    }catch(e){fail(message(e));}finally{wait("");}
  }
  async function validate(){
    wait("Validating source and preparing requirements…");fail("");show(undefined);
    try{
      const cmd:Command={op:"preview",source,version:state.version,headers:grid[index],rows:dataRows(grid,index,map,source).map(r=>stagedRows.length?{...r,...stagedRows[r.line-2]}:r),file:name};
      const result=await request<Preview>(cmd);show({...result,cmd});
    }catch(e){fail(message(e));}finally{wait("");}
  }
  return <>
    <section className="panel cn-stack"><div className="between cn-tools"><h3 className="cn-import-title"><FileUp/>Source reports</h3><small>First sheet · {limits.fileBytes/1048576} MB max</small></div>
      <fieldset disabled={!!busy} className="cn-stack">
        <div className="cn-tools"><label>Import source<select value={sobMode?"SOB":source} onChange={e=>{reset();selectSob(e.target.value==="SOB");if(e.target.value!=="SOB")choose(e.target.value as Source);}}>
          {Object.entries(sourceNames).filter(([k])=>k!=="BULK"&&(!monthlyOnly||k==="IMP-01"||k==="IMP-02")).map(([k,v])=><option value={k} key={k}>{k} · {v}{k==="IMP-01"?" (BID)":k==="IMP-02"?" (TVPB)":""}</option>)}<option value="SOB">SOB · Target vs Achievement</option></select></label>
        </div>
        {sobMode?<SobImport state={state} save={save} admin={rights.role==="Admin"}/>:<>
        <div className="cn-import-quality" role="status"><strong>Source quality</strong><span>{quality.last?"Last saved import · "+new Date(quality.last.at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST · "+quality.last.status:"No saved import in recent history"}</span>{quality.last&&<small>{quality.last.rejected} invalid · {quality.last.conflicting} conflicts · {quality.last.duplicate} unchanged</small>}{quality.sameFile&&<small className="cn-quality-warning">Same filename appears in recent history. Verify this is the latest report; filename alone does not identify duplicate content.</small>}</div>
        {!enabled?<p>Import permission is required for this source. Contact an administrator.</p>:<>
          <input hidden aria-label="Select report" type="file" ref={picker} key={source} accept=".xls,.xlsx,.csv,.html,.htm"
            onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void read(f);}}/>
          <button type="button" className="cn-drop" data-dragging={dragging} data-loaded={!!grid.length} onClick={()=>picker.current?.click()}
            onDragOver={e=>{
              if(busy||!e.dataTransfer.types.includes("Files"))return;
              e.preventDefault();e.dataTransfer.dropEffect="copy";setDragging(true);
            }}
            onDragLeave={()=>setDragging(false)}
            onDrop={e=>{
              e.preventDefault();setDragging(false);
              if(busy||!e.dataTransfer.types.includes("Files"))return;
              const files=e.dataTransfer.files;
              if(files.length!==1){
                setGrid([]);show(undefined);file("");fail("Drop one report at a time.");return;
              }
              void read(files[0]);
            }}>
            <span className="cn-drop-icon">{grid.length&&!dragging?<FileSpreadsheet size={25}/>:<CloudUpload size={26}/>}</span>
            <span className="cn-drop-copy" aria-live="polite">
              <strong>{dragging?"Drop to read the report":grid.length?name:"Drag and drop your report here"}</strong>
              <small>{grid.length&&!dragging
                ?(grid.length-index-1).toLocaleString("en-US")+" rows below header · "+grid[index].length+" columns"
                :"XLS, XLSX, CSV or HTML · One file at a time"}</small>
            </span>
            <span className="cn-browse">{grid.length?<><RefreshCw size={16}/>Replace file</>:<><FolderOpen size={17}/>Browse files</>}</span>
          </button>
          {monthly&&<div className="cn-tools">
            {!!grid.length&&<button type="button" className="primary" onClick={validate}>Preview import</button>}
            <small>{grid.length?"Review the preview, then select Commit import to save.":"One file can cover multiple months."} Dispatch dates determine the month. Invoice dates are provisional when dispatch is unknown.</small>
          </div>}
          {!monthly&&<p>{erp
            ?<>Branch <strong>{state.settings.branch}</strong> · {canEdit(rights)
              ?"Match by Trip No and ERP customer code. Committing fills blank CNS numbers and dates, then checks other fields in ERP reconciliation. Existing CNS details stay unchanged."
              :"Your role can reconcile recorded CNS entries only."}</>
            :<>Only rows with a trip in <strong>{sourceNames[source==="IMP-05"?"IMP-02":"IMP-01"]}</strong> are saved. Upload again after adding more monthly trips.</>}
            {source==="IMP-03"||source==="IMP-04"?<> Only {source==="IMP-03"?"Bangalore (TVPB)":"Nagpur (TVPN)"} stockyard trips qualify.</>:null}
            {" "}All original columns are kept for saved rows.</p>}
          <details><summary>Paste portal table</summary><textarea aria-label="Portal table" rows={4} value={text} onChange={e=>paste(e.target.value)}/><button className="outline" disabled={!text} onClick={()=>read(text)}>Read table</button></details>
          {monthly&&monthlyOnly&&!hosted&&rights.role==="Admin"&&<button className="outline" onClick={stagedReport}>Read staged workbook for this source</button>}
          {monthly&&<details><summary>Use existing dispatch VINs</summary><div className="cn-tools"><input placeholder="Exact trip number" aria-label="Existing dispatch trip" value={trip} onChange={e=>find(e.target.value)}/><button className="outline" disabled={!trip.trim()} onClick={existing}>Review dispatch rows</button></div></details>}
          {!!grid.length&&<><div className="cn-tools between"><label>Header row<input type="number" disabled={!!stagedRows.length} value={index+1} min="1" max={grid.length} onChange={e=>{const i=+e.target.value-1;if(grid[i])detect(grid,i);}}/></label>
            <button type="button" className="link" onClick={reset}><X size={15}/>Clear report</button></div>
            <div className="scroll"><table><thead><tr>{grid[index].map((h,i)=><th key={i}>{h||"—"}</th>)}</tr></thead>
              <tbody>{grid.slice(index+1,index+4).map((row,i)=><tr key={i}>{row.map((v,c)=><td key={c}>{displayCell(grid[index][c]||"",v)}</td>)}</tr>)}</tbody></table></div>
            {<>
              <details><summary>Review column mapping</summary><div className="cn-fields">{Object.entries(fields[source]).map(([k,h])=><label key={k}>{h}<select value={map[k]} disabled={source==="IMP-05"&&k==="secondaryGrossFreight"||["IMP-03","IMP-04"].includes(source)&&["primaryGrossFreight","secondFreight"].includes(k)} onChange={e=>{show(undefined);setMap({...map,[k]:+e.target.value});}}>
                <option value={-1}>Unmapped</option>{grid[index].map((v,n)=><option key={n} value={n}>{n+1} · {v}</option>)}</select></label>)}</div></details>
              {!monthly&&<div><button className="outline" onClick={validate}>Preview import</button></div>}
            </>}
          </>}
          {preview&&<div ref={review} className="cn-stack" aria-live="polite"><h3>Review before committing</h3><Counts log={preview.log}/><div className="cn-import-quality"><strong>{preview.log.rejected||preview.log.conflicting||preview.log.held?"Review required":"No invalid, conflicting or held rows reported"}</strong><small>{preview.log.rejected} invalid · {preview.log.conflicting} conflicts · {preview.log.held??0} held. Existing validation and commit rules apply.</small></div>{monthly&&<ImportStats log={preview.log}/>}
            {!!preview.proposals?.length&&<ErpPreview items={preview.proposals} log={preview.log}/>}
            {noChanges&&<p role="status">{preview.log.held?"No changes to save. Review the held entries above.":preview.log.duplicate?"No new or changed rows to save. Existing entries are unchanged.":"No matching rows to save. Check the selected source and trip numbers."}</p>}
            <details><summary>{preview.total} changes{preview.total>100?" · Showing first 100":""}</summary><div className="cn-issues">{preview.changes.map((c,i)=><details key={i}><summary>{c.entity} · {c.key} {c.entity==="job"?(c.after as Job).status:""}</summary>
              <pre>{JSON.stringify({before:c.before,after:c.after},null,2)}</pre></details>)}</div></details>
            <div><button className="primary" disabled={noChanges||!monthly&&!!preview.log.conflicting||!!preview.log.rejected&&!erp} onClick={async()=>{
              if(!confirm(monthly?"Commit "+preview.log.total.toLocaleString("en-IN")+" rows from "+name+" ("+(source==="IMP-01"?"BID":"TVPB")+")? Review exceptions in Dispatch Data.":erp?"Fill "+(preview.log.filled??0)+" blank CNS entries and reconcile saved records? "+(preview.log.held??0)+" held for review. Enabled Outlook automation may submit newly matched entries.":"Commit validated rows and log exceptions? Existing records omitted from the report stay unchanged."))return;
              wait("Committing…");try{await save({...preview.cmd,op:"commit"});reset();}catch(e){fail(message(e));}finally{wait("");}
            }}>Commit import</button></div></div>}
        </>}
        </>}
      </fieldset>
      {busy&&<div role="status"><progress/> {busy}</div>}
      {error&&<p role="alert" className="error">{error}</p>}
    </section>
    {!sobMode&&<SourceData key={source} state={state} save={save} source={source}/>}
  </>;
}
function Grants(){
  const [team,setTeam]=useState<Operator[]>();
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  const [notice,notify]=useState("");
  useEffect(()=>{request<{operators:Operator[]}>({op:"team"}).then(d=>setTeam(d.operators)).catch(e=>fail(message(e)));},[]);
  async function save(form:HTMLFormElement,user:Operator){
    const data=new FormData(form);
    const rights={create:data.has("create"),update:data.has("update")};
    if(!window.confirm("Save CNS permissions for "+user.name+"? Import "+(rights.create?"on":"off")+", update "+(rights.update?"on":"off")+"."))return;
    wait(true);fail("");notify("");
    try{
      const result=await request<{operators:Operator[]}>({op:"grant",member:user.member,rights});
      setTeam(result.operators);notify("Permissions saved for "+user.name+".");
    }catch(err){fail(message(err));}finally{wait(false);}
  }
  return <div className="cn-stack">
    <h3>Operations permissions</h3>
    {team?.map(user=><form key={user.member+user.create+user.update} className="cn-permission" onSubmit={e=>{e.preventDefault();void save(e.currentTarget,user);}}>
      <b>{user.name}</b>
      <label className="cn-check"><input type="checkbox" name="create" defaultChecked={user.create}/>Import</label>
      <label className="cn-check"><input type="checkbox" name="update" defaultChecked={user.update}/>Update</label>
      <button className="outline" disabled={busy}>Save permissions</button>
    </form>)}
    {team?.length===0 && <p>No active Operations users.</p>}
    {!team&&!error&&<p role="status">Loading team…</p>}
    {error&&<p role="alert" className="error">{error}</p>}
    {notice&&<p role="status" className="prod-saved">{notice}</p>}
  </div>;
}

export function Masters({state,save,rights}:Workspace&{save:Save}){
  const [cfg,set]=useState<Settings>(state.settings),[error,fail]=useState(""),[reason,why]=useState("");
  const change=(p:Partial<Settings>)=>set({...cfg,...p});
  return <section className="panel cn-stack">{rights.role==="Admin"&&<Grants/>}<h3>Preparation rules</h3>
    <fieldset className="cn-stack" disabled={rights.role!=="Admin"}>
      <div className="cn-fields">{(["TVPB","TVPN"] as const).map(k=><label key={k}>{k} address<input value={cfg.addresses[k]} onChange={e=>change({addresses:{...cfg.addresses,[k]:e.target.value}})}/></label>)}
        <label>ERP branch<input value={cfg.branch} onChange={e=>change({branch:e.target.value})}/></label>
        {(["tli","billed","pending","notBill","dealerGroups"] as const).map((k,i)=><label key={k}>{["TLI aliases","Prepared flags","Pending flags","Not to bill flags","Approved BID dealer groups"][i]}<input placeholder="Comma-separated values" value={cfg[k].join(",")} onChange={e=>change({[k]:e.target.value.split(",")})}/></label>)}</div>
      {rights.role==="Admin"&&<div className="cn-tools"><label>Change reason<input value={reason} onChange={e=>why(e.target.value)}/></label><button className="primary" disabled={!reason.trim()} onClick={async()=>{
        if(!confirm("Apply these settings and revalidate existing trips?"))return;
        try{await save({op:"config",settings:cfg,reason});}catch(e){fail(message(e));}
      }}>Save & revalidate</button></div>}
    </fieldset>
    {error&&<p role="alert" className="error">{error}</p>}
  </section>;
}
