import {useMemo,useState} from "react";
import {ListChecks,RefreshCw,Users} from "lucide-react";
import {diagnosticRows,transporterList} from "../lib/cns-secondary";
import {primaryErpCustomers} from "../lib/cns-model";
import type {Workspace,Save} from "./cns-import";
import type {Command} from "../lib/cns-command";
import {message} from "./ui";
const headings=["System Trip No","System Load No","Matched Source Trip","Matched Secondary Load","Source report / row","Source field","Available source value","Missing processed field","Failure reason"];

export function SecondaryTools({state,rights,save,locked,compact=false}:{locked:boolean;save:Save;compact?:boolean}&Workspace){
  const [panel,setPanel]=useState(""),[query,find]=useState(""),[page,go]=useState(0),[reason,select]=useState("");
  const [busy,wait]=useState(false),[error,fail]=useState("");
  const jobs=useMemo(()=>Object.values(state.jobs).filter(j=>j.active&&j.origin==="TVPB"),[state]);
  const names=useMemo(()=>transporterList(state),[state]);
  const diagnostics=useMemo(()=>panel==="issues"?diagnosticRows(state,jobs):[],[panel,state,jobs]);
  const admin=rights.role==="Admin";
  const mayRun=admin||rights.role==="Operations"&&rights.update;
  const match=(text:string)=>text.toLowerCase().includes(query.trim().toLowerCase());
  const list=names.filter(x=>match([x.name,...x.mappings.flatMap(m=>[m.customer,m.code])].join(" ")));
  const rows=diagnostics.filter(r=>(!reason||r[8]===reason)&&match(r.join(" ")));
  const mapping=panel==="map",total=mapping?list.length:rows.length,last=Math.max(0,Math.ceil(total/25)-1);
  const p=Math.min(last,page),start=p*25;
  function toggle(id:string){setPanel(panel===id?"":id);find("");select("");go(0);fail("");}
  async function apply(cmd:Command){
    if(locked||busy)return;
    wait(true);fail("");
    try{await save(cmd);}catch(e){fail(message(e));}finally{wait(false);}
  }
  const issues=jobs.filter(j=>j.issues.length).length;
  return <section aria-label="Secondary tools" className={compact&&!panel?"cn-stack cn-secondary":"panel cn-stack cn-secondary"}>
    <div className="between cn-tools">
      {!compact&&<h3>Secondary movement</h3>}
      <div className="cn-tools cn-secondary-actions">
        <button className={mapping?"primary":"outline"} aria-expanded={mapping} onClick={()=>toggle("map")}><Users size={15}/>Primary TPT Mapping Master ({names.length})</button>
        <button className={panel==="issues"?"primary":"outline"} aria-expanded={panel==="issues"} onClick={()=>toggle("issues")}><ListChecks size={15}/>Source diagnostics{issues?" ("+issues+")":""}</button>
        {mayRun&&<button className="outline" disabled={locked||busy||!jobs.length} onClick={()=>{
          if(confirm("Repair unconfirmed Secondary dispatch dates using matched SEC_LOAD_DATE? Confirmed or manual dates, CNS details and freight will remain unchanged."))void apply({op:"repairSecondaryDates"});
        }}>Repair Dispatch Dates</button>}
        {mayRun&&<button className="outline" disabled={locked||busy||!jobs.length} onClick={()=>{
          if(confirm("Recheck all Secondary requirements against stored reports? Saved CNS entries will be retained."))void apply({op:"reprocessSecondary"});
        }}><RefreshCw size={14}/>{busy?"Processing…":"Reprocess Pending Records"}</button>}
      </div>
    </div>
    {locked&&panel&&<small>Save edits to unlock mapping and reprocessing.</small>}
    {error&&<p className="error" role="alert">{error}</p>}
    {panel&&<>
      {mapping&&<details>
        <summary>Permanent Primary ERP customers</summary>
        <dl className="cn-detail">{Object.entries(primaryErpCustomers).map(([code,name])=>
          <div key={code}><dt>{code}</dt><dd>{name}</dd></div>)}</dl>
      </details>}
      <div className="cn-tools">
        <label>{mapping?"Find primary transporter or ERP customer":"Search source diagnostics"}<input type="search" value={query} onChange={e=>{find(e.target.value);go(0);}}/></label>
        {!mapping&&<label>Failure reason<select value={reason} onChange={e=>{select(e.target.value);go(0);}}>
          <option value="">All reasons</option>{[...new Set(diagnostics.map(r=>r[8]))].sort().map(r=><option key={r}>{r}</option>)}
        </select></label>}
        <strong>{total} {mapping?"transporters":"diagnostic rows"}</strong>
      </div>
      <div className="scroll cn-table"><table aria-label={mapping?"Primary TPT Mapping Master":"Secondary source diagnostics"}>
        <thead><tr>{(mapping?["Primary TPT Name","ERP Customer Name","ERP Customer Code","Mapping Status","Affected CNS Records","Action"]:headings).map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>
        {mapping?list.slice(start,start+25).map(({name,count,mappings},i)=>{
          const link=mappings.length===1?mappings[0]:undefined,form="tpt-"+i;
          return <tr key={JSON.stringify([name,link])}><td>{name}</td>
            <td><input form={form} disabled={!admin||busy||locked} aria-label={"ERP customer name for "+name} name="customer" required defaultValue={link?.customer} maxLength={512}/></td>
            <td><input form={form} disabled={!admin||busy||locked} aria-label={"ERP customer code for "+name} name="code" required defaultValue={link?.code} maxLength={90}/></td>
            <td><span className={"badge "+(link?"positive":"")}>{link?"Mapped":mappings.length?"Conflicting mappings":"Pending"}</span></td><td>{count}</td>
            <td>{admin?<form id={form} onSubmit={e=>{
              e.preventDefault();
              const data=new FormData(e.currentTarget),code=String(data.get("code")??"").trim(),customer=String(data.get("customer")??"").trim();
              if(!code||!customer){fail("Enter the ERP customer name and code.");return;}
              if(confirm("Save "+name+" as "+customer+" ("+code+") for "+count+" current requirements and future trips?"))
                void apply({op:"mapPrimaryTpt",mapping:{name,customer,code}});
            }}><button className="primary" disabled={busy||locked}>Save Mapping</button></form>:"Admin only"}</td>
          </tr>;
        }):rows.slice(start,start+25).map((row,i)=><tr key={i}>{row.map((v,k)=><td key={k}>{v||"—"}</td>)}</tr>)}
        </tbody></table>
      </div>
      {!total&&<p>{mapping?"No matching transporters.":"No issues match these filters."}</p>}
      <div className="between cn-tools"><button className="outline" disabled={!p} onClick={()=>go(p-1)}>Previous</button>
        <small>Page {p+1} of {last+1}</small><button className="outline" disabled={p>=last} onClick={()=>go(p+1)}>Next</button></div>
    </>}
  </section>;
}

