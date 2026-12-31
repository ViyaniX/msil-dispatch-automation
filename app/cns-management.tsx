"use client";
import {HistoryImport} from "./history-import";
import {HistoricalDispatch} from "./historical-dispatch";
import {hosted} from "./ui";

import {SobDashboard} from "./sob-workspace";
import {DispatchRegister,prepareDispatchRegister} from "./dispatch-register";
import {MonthlyWorkspace} from "./monthly-workspace";
import {BatchList} from "./monthly-forms";

import {MismatchReview} from "./cns-review";
import {BulkMismatchReview,bulkCandidates} from "./cns-bulk-review";
import {FieldFilters,filterData,reviewRows,type Filters} from "./cns-field-filters";
import {DateFields,OriginShortcuts,PeriodShortcuts} from "./quick-filters";
import {useState,useEffect,useMemo,useRef} from "react";
import {searchTermsFor,matchesSearch,compareCells} from "../lib/cns-search";
import {workspaceIndex,workspaceSearch,workspaceDateSuggestions} from "../lib/cns-view-cache";
import {RefreshCw,SlidersHorizontal,ChevronRight,Columns3,Download,Search,Save as SaveIcon,X,FileUp,FileSpreadsheet,Printer} from "lucide-react";
import {businessKey,sourceNames,displayTime,type Source,type Fields,type Job,type Log} from "../lib/cns-model";
import {canImport,canEdit,type Command} from "../lib/cns-command";
import {canRecordCns,primaryPodDates,pendingDirectTrips} from "../lib/cns-engine";
import {mismatch,mismatchHeaders,heads,podHeads,keyOf,values,reportNames,pick,dashboardReport,reportEvidence,exportSheets,matchedForBilling,sharedCnsSheets,inr,ready,type Sheet} from "../lib/cns-reports";
import type {DispatchRecord} from "../lib/types";
import {Dialog,Empty,message} from "./ui";
import {ImportCentre,Masters,request,type Workspace,type Save} from "./cns-import";
import {SourceData} from "./cns-sources";
import {SecondaryTools} from "./cns-secondary";
import Dashboard from "./cns-dashboard";
import type {ActivityRecord} from "../lib/cns-dashboard-metrics";
import {currentMonthIST,displayCell,displayDate,enteredDate,istDay,monthRange,monthLabel,selectedMonth} from "../lib/cns-model";
import {fiscal,fyMonths,fyName,type Snapshot} from "../lib/monthly";
import {CnsDate} from "./cns-date";
import {Outlook} from "./cns-outlook";
import "./cns.css";
import type {DashboardRequirements} from "../lib/cns-paged-read";
import {parseCnsDrafts,mismatchFieldCounts} from "../lib/cns-workflow-insights";

import {CnsShell,type SessionProps} from "./cns-shell";
import {logoPath} from "./company-logo";
const auditValue=(v:unknown)=>v&&typeof v==="object"?JSON.stringify(v):String(v??"-");
const reportOptions=[3,4,5,6,7,9,12,13,18,15,20,2,21,22];
const erpColumn=heads.indexOf("ERP Reconciliation"),dependenciesColumn=heads.indexOf("Dependencies");
const cnsStatus=heads.indexOf("CNS Status"),cnsNumber=heads.indexOf("CNS Number"),cnsDate=heads.indexOf("CNS Date");
const cols=[0,3,4,14,13,15,8,9,11,12,16,23,cnsDate,cnsNumber,cnsStatus];
const movements=[
  {key:"1068",title:"1068 · Primary",route:"Plant → Dealer"},
  {key:"1070",title:"1070 · Primary",route:"Plant → TVPB / TVPN"},
  {key:"1069",title:"1069 · Primary",route:"Second leg by TLI / other LSP"},
  {key:"Secondary",title:"Secondary",route:"TVPB → Dealer"}
];
const pending=(j:Job)=>!j.cns||!j.created;
type Event={before:Job|null;after:Job;log:Log};
function Trip({j,workspace,save,close,now,suggested,draft,quickUpdate=false}:{j:Job;workspace:Workspace;save:Save;close:()=>void;now:number;suggested:string;draft?:Fields;quickUpdate?:boolean}){
  const [correct,amend]=useState(quickUpdate);
  const [dateText,setDateText]=useState(draft?.created??displayDate(j.created||suggested));
  const [events,set]=useState<Event[]>([]),[error,fail]=useState(""),[busy,wait]=useState(false);
  const evidence=Object.values(workspace.state.rows).filter(e=>e.fields.trip===j.trip);
  const [prior,linked]=useState<DispatchRecord[]>([]);
  useEffect(()=>{
    if(quickUpdate)return;
    let live=true;
    const keys=[keyOf(j)];
    if(j.fromUnmapped)keys.push(businessKey(j.trip,""));
    for(const code of j.secondaryInfo?.previousCodes??[])if(code&&code!==j.code)keys.push(businessKey(j.trip,code));
    Promise.all(keys.map(key=>request<{events:Event[]}>({op:"history",key})))
      .then(results=>{if(live)set(results.flatMap(d=>d.events));}).catch(e=>{if(live)fail(message(e));});
    if(workspace.rights.role!=="Accounting"){
      request<{records:DispatchRecord[]}>({op:"links",trip:j.trip,origin:j.origin}).then(d=>{if(live)linked(d.records);}).catch(e=>{if(live)fail(message(e));});
    }
    return ()=>{live=false;};
  },[j,workspace.rights.role,quickUpdate]);
  const podDate=useMemo(()=>j.code==="1069"?primaryPodDates(workspace.state):undefined,[j.code,workspace.state]);
  const data=values(j,workspace.state.settings,0,podDate);
  const title="Trip "+j.trip+" · "+(j.code||(j.origin==="TVPB"?"Secondary":"Review"));
  return <Dialog title={quickUpdate?"Update CNS · "+title:title} close={close}>
    <div className="cn-stack"><p><b>{j.status}</b> · {j.quantity} CBUs</p>
      {j.code==="1069"&&<p>Second-leg load · <b>{data[13]||"Awaiting SEC_LOAD_NO"}</b> · Carrier · <b>{data[15]||"Awaiting SEC_REG_NO"}</b></p>}
      {data[dependenciesColumn]&&<p className="cn-alert">{data[dependenciesColumn]}</p>}
      <MismatchReview j={j} admin={workspace.rights.role==="Admin"} update={quickUpdate} save={save} close={close}/>
      {suggested&&<p>Source date · {displayDate(suggested)}</p>}
      {j.secondaryInfo&&!quickUpdate&&<dl className="cn-detail">
        <div><dt>Primary TPT</dt><dd>{j.primary||"—"}</dd></div>
        <div><dt>ERP customer</dt><dd>{j.secondaryInfo.erpCustomer||"—"} · {j.code||"—"}</dd></div>
        <div><dt>Dealer code</dt><dd>{j.secondaryInfo.dealerCode||"—"}</dd></div>
        <div><dt>POD date</dt><dd>{displayDate(j.secondaryInfo.podDate)||"—"}</dd></div>
        <div><dt>Secondary carrier · SEC_CONS / CONS_NAME</dt><dd>{j.secondaryInfo.carrierCode||"—"} · {j.secondaryInfo.carrierName||"—"}</dd></div>
      </dl>}
      {canEdit(workspace.rights)&&(canRecordCns(j)||!!j.cns&&workspace.rights.role==="Admin")&&<form className="cn-stack" onSubmit={async e=>{
        e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>;
        f.created=enteredDate(dateText);
        if(!f.created||f.created>istDay(now)){fail("Enter a valid CNS date in DD-MMM-YYYY format, no later than today.");return;}
        if(correct&&f.reason.trim().length<5){fail("Enter a correction reason of at least 5 characters.");return;}
        if(!confirm(correct?"Update CNS details for trip "+j.trip+" and reopen ERP reconciliation?":"Record these ERP details in the tracker?"))return;
        wait(true);
        try{await save({op:correct?"correct":"manual",rows:[{line:1,fields:{...f,trip:j.trip,code:j.code}}],reason:correct?f.reason:f.remarks});close();}catch(e){fail(message(e));}finally{wait(false);}
      }}>
        {!quickUpdate&&workspace.rights.role==="Admin"&&j.cns&&<label><span><input type="checkbox" checked={correct} onChange={e=>amend(e.target.checked)}/> Correct CNS details and reopen reconciliation</span></label>}
        <div key={String(correct)} className="cn-fields"><label>CNS number<input name="cns" required defaultValue={j.cns||draft?.cns||""} readOnly={!correct&&!!j.cns}/></label>
          <label>CNS date<CnsDate name="created" label="CNS date" value={dateText} onChange={setDateText} max={istDay(now)} disabled={!correct&&!!j.created}/></label>
          <label>Creation time · IST (optional)<input type="time" step="1" name="time" defaultValue={j.time} readOnly={!correct&&!!j.time}/></label>
          <label>Remarks<input name="remarks" maxLength={512} defaultValue={j.remarks}/></label></div>
        {correct&&<label>Reason for correction<input name="reason" required minLength={5} maxLength={512}/></label>}
        <div className="cn-tools">
          <button className="primary" disabled={busy||!!j.cns&&!correct}>{busy?"Saving…":correct?"Save correction":"Record CNS details"}</button>
          {quickUpdate&&<button className="outline" type="button" disabled={busy} onClick={close}>Cancel</button>}
        </div>
      </form>}
      {!quickUpdate&&canEdit(workspace.rights)&&<form className="cn-tools" onSubmit={async e=>{
        e.preventDefault();const remarks=String(new FormData(e.currentTarget).get("note"));
        if(!confirm("Save remarks for trip "+j.trip+"?"))return;
        wait(true);try{await save({op:"note",reason:remarks,rows:[{line:1,fields:{trip:j.trip,code:j.code,remarks}}]});close();}catch(e){fail(message(e));}finally{wait(false);}
      }}><label>Review remarks<input name="note" required maxLength={512} defaultValue={j.remarks}/></label><button className="outline" disabled={busy}>Save remarks</button></form>}
      {error&&<p role="alert" className="error">{error}</p>}
      {!quickUpdate&&<>
      <details><summary>Preparation details</summary><dl className="cn-detail">{(podDate?podHeads:heads).slice(1).map((h,i)=><div key={h}><dt>{h}</dt><dd>{data[i+1]===""?"—":displayCell(h,String(data[i+1]))}</dd></div>)}</dl></details>
      <details open><summary>Linked dispatch & source rows ({prior.length+evidence.length})</summary>
        <div className="cn-issues">
          {prior.map(r=><p key={r.id}>Dispatch #{r.id} · {r.VIN_Number||"VIN missing"} · {displayDate(String(r.Dispatch_Date||""))||"Undated"} · {r.CNS_Number||"No CNS recorded"}</p>)}
          {evidence.map((r,i)=><details key={i}><summary>{sourceNames[r.source]} · {r.fields.vin||r.fields.cns||r.fields.load} · {r.fields.engine} {r.fields.model}</summary>
            <p>{r.file} · Row {r.line} · {displayTime(r.at)}</p>{r.raw?<dl>{r.raw.headers.map((h,k)=><div key={k}><dt>{h}</dt><dd>{displayCell(h,r.raw!.values[k])||"—"}</dd></div>)}</dl>:<pre>{JSON.stringify(r.fields,null,2)}</pre>}</details>)}
        </div></details>
      <details><summary>Change history ({events.length})</summary>{events.map(({log,before,after},i)=><details key={i}>
        <summary>{displayTime(log.at)} · {log.actor} · {log.source}</summary><p>{log.reason}</p>
        {Object.entries(after).filter(([k,v])=>JSON.stringify(before?.[k as keyof Job])!==JSON.stringify(v)).map(([k,v])=><p key={k}>{k} · {auditValue(before?.[k as keyof Job])} → {auditValue(v)}</p>)}
      </details>)}</details>
      </>}
    </div>
  </Dialog>;
}
async function printReports(list:Sheet[],at:number){
  const el=document.createElement("section");el.id="cns-print";
  function node(parent:HTMLElement,tag:string,text=""){const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;}
  for(const sheet of list){
    const columns=sheet.header.length>20
      ?["Trip No","ERP Customer Code","Invoice Date",sheet.header.includes("Dispatch Date")?"Dispatch Date":"POD Date",
        "Consigner Name","Consignee Name","Carrier No","CBU Quantity","Freight Amount","CNS Status","CNS Number","CNS Date","Bill Status"]
        .map(h=>sheet.header.indexOf(h)).filter(i=>i>=0)
      :sheet.header.map((_,i)=>i);
    const title=node(el,"h2",sheet.name+" · "+displayTime(new Date(at).toISOString())+" IST");
    const logo=new Image(84,63);
    logo.alt="Transystem";logo.src=logoPath;title.prepend(logo);
    const t=node(el,"table"),h=node(node(t,"thead"),"tr"),body=node(t,"tbody");
    columns.forEach(i=>node(h,"th",sheet.header[i]));
    for(const row of sheet.rows){const tr=node(body,"tr");columns.forEach(i=>node(tr,"td",displayCell(sheet.header[i],String(row[i]))));}
  }
  await Promise.allSettled(Array.from(el.querySelectorAll("img"),img=>img.decode()));
  document.body.append(el);try{window.print();}finally{el.remove();}
}
export default function CnsManagement(session:SessionProps){
  const [dispatchView,setDispatchView]=useState(8);
  const [legacyDispatch,setLegacyDispatch]=useState<number>();
  const [sobImport,setSobImport]=useState(false);
  const [staging,setStaging]=useState<"import"|"results"|null>(null);
  const [startup,setStartup]=useState<{jobs:Job[];month:string;queryMs:number;readyMs:number}>();
  const [needFull,setNeedFull]=useState(!hosted);
  const [dashboardData,setDashboardData]=useState<DashboardRequirements>();
  const [batchPaste,setBatchPaste]=useState("");
  const [pasteMessage,setPasteMessage]=useState("");
  const [refreshing,setRefreshing]=useState(false);
  const [data,set]=useState<Workspace>(),[tab,view]=useState(0),[error,fail]=useState(""),[notice,notify]=useState("");
  const [sobSnapshots,setSobSnapshots]=useState<Snapshot[]>();
  const [sobBusy,setSobBusy]=useState(false),[sobError,setSobError]=useState("");
  const [sobRefresh,refreshSob]=useState(0);
  const sobActive=tab===8;
  const lastSobRefresh=useRef(0);
  // Cache only in this signed-in workspace instance. Revalidate on each visit,
  // explicit refresh and after writes; never use persistent browser storage.
  useEffect(()=>{
    if(!hosted||!sobActive)return;
    let live=true;
    async function load(){
      await Promise.resolve();
      if(!live)return;
      setSobBusy(true);setSobError("");
      try{
        const force=sobRefresh!==lastSobRefresh.current;
        lastSobRefresh.current=sobRefresh;
        const rows=await request<Snapshot[]>({op:"sobRead",force});
        if(live)setSobSnapshots(rows);
      }catch(e){if(live){setSobSnapshots(undefined);setSobError(message(e));}}
      finally{if(live)setSobBusy(false);}
    }
    void load();
    return ()=>{live=false;};
  },[sobActive,sobRefresh]);
  const localSob=useMemo(()=>!hosted&&data?Object.values(data.state.work||{}).filter((v):v is Snapshot=>v.kind==="sob"&&v.approved):undefined,[data]);
  const [now,clock]=useState(()=>Date.now()),[refresh,reload]=useState(0),[busy,wait]=useState(false);
  const [q,search]=useState(""),[range,setRange]=useState<{from:string;to:string}>(),[chosenBasis,date]=useState(heads.indexOf("Dispatch Date"));
  const [secondaryBasis,setSecondaryBasis]=useState(4);
  const {from,to}=range??currentMonthIST(now);
  const [active,filter]=useState<Filters>({}),[regularCols,setRegularCols]=useState(cols),[page,go]=useState(0);
  const [secondaryCols,setSecondaryCols]=useState(cols);
  const [sort,order]=useState(14),[desc,reverse]=useState(false),[opened,setOpened]=useState<{job:Job;quickUpdate:boolean}>();
  function expand(job:Job,quickUpdate=false){setOpened({job,quickUpdate});}
  const [report,choose]=useState(reportOptions[0]),[mode,scope]=useState("Filtered");
  const [drill,focus]=useState<{name:string;keys:Set<string>}>();
  const [category,chooseCategory]=useState("1068"),[stage,showStage]=useState("Pending CNS");
  const [movement,setMovement]=useState("");
  const secondaryView=tab===2&&category==="Secondary";
  const podView=tab===2&&category==="1069"||tab===5&&movement==="1069";
  const [onwardBasis,setOnwardBasis]=useState(3);
  const basis=secondaryView||movement==="Secondary"?secondaryBasis:podView?onwardBasis:chosenBasis;
  const headings=podView?podHeads:heads;
  const [bulkOpen,setBulkOpen]=useState(false);
  const [drafts,edit]=useState<Record<string,Fields>>({}),[source,pickSource]=useState<Source>("IMP-01");
  const [extra,rawCols]=useState<string[]>([]);
  const [columnSearch,findColumn]=useState("");
  const matchesColumn=(title:string)=>title.toLowerCase().includes(columnSearch.trim().toLowerCase());
  const [showFilters,toggleFilters]=useState(false),[showColumns,toggleColumns]=useState(false);
  const edited=Object.keys(drafts).length;
  useEffect(()=>{
    if(!edited)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[edited]);
  useEffect(()=>{
    if(!notice)return;
    const timer=setTimeout(()=>notify(""),10000);
    return ()=>clearTimeout(timer);
  },[notice]);

  // Only fetch the current month on a normal hosted dashboard visit.
  // First paint uses a small current-month payload; prepare the rest after paint.
  const monthStart=currentMonthIST(now).from;
  useEffect(()=>{
    if(!hosted||needFull||data||sobActive)return;
    let live=true;
    request<{jobs:Job[];month:string;queryMs:number;readyMs:number}>({op:"dashboardStart",monthStart})
      .then(preview=>{if(live){setStartup(preview);clock(Date.now());}})
      .catch(()=>{if(live)setNeedFull(true);});
    return ()=>{live=false;};
  },[refresh,monthStart,needFull,data,sobActive]);
  // Prepare all sections once the initial dashboard is visible. The full read
  // reuses the verified requirements projection at the same DB revision.
  // If the operator navigates early, the foreground request joins that flight.
  useEffect(()=>{
    if(!hosted||!startup||needFull||data||sobActive)return;
    let live=true,loading=false;
    async function warm(){
      if(document.hidden||loading)return;
      loading=true;
      try{
        const workspace=await request<DashboardRequirements>({op:"dashboardRead"});
        if(live){setDashboardData(workspace);clock(Date.now());}
      }catch(e){if(live)fail(message(e));}
      if(!live||document.hidden){loading=false;return;}
      try{
        const workspace=await request<Workspace>({op:"read"});
        if(live){set(previous=>previous??workspace);fail("");clock(Date.now());}
      }catch{/* The dashboard remains usable. Explicit navigation or refresh retries the full read. */}
      finally{loading=false;}
    }
    const timer=setTimeout(()=>void warm(),100);
    const visible=()=>void warm();
    document.addEventListener("visibilitychange",visible);
    return ()=>{live=false;clearTimeout(timer);document.removeEventListener("visibilitychange",visible);};
  },[startup,needFull,data,sobActive]);
  // Warm SOB after the main dashboard's first paint. Entering SOB while the
  // request is running reuses the same authenticated flight, not another query.
  const sobWarmReady=hosted&&tab===0&&!!(startup||data)&&!refreshing;
  useEffect(()=>{
    if(!sobWarmReady)return;
    const timer=setTimeout(()=>{
      if(!document.hidden)void request<Snapshot[]>({op:"sobRead"}).catch(()=>{});
    },700);
    return ()=>clearTimeout(timer);
  },[sobWarmReady]);
  // Fetch the spreadsheet module without blocking page or report rendering.
  const exportReady=!!data;
  useEffect(()=>{
    if(!exportReady)return;
    const timer=setTimeout(()=>{
      if(!document.hidden)void Promise.all([import("../lib/cns-export"),import("exceljs")]).catch(()=>{});
    },500);
    return ()=>clearTimeout(timer);
  },[exportReady]);
  useEffect(()=>{
    const timer=setInterval(()=>clock(Date.now()),30000);
    return ()=>clearInterval(timer);
  },[]);
  useEffect(()=>{
    if(!needFull)return;
    let live=true;
    async function load(){
      setRefreshing(true);
      let v:Workspace;
      try{
        v=await request<Workspace>({op:"read"});
      }
      catch(e){if(live){fail(message(e));setRefreshing(false);}return;}
      if(!live)return;
      if(live){set(v);clock(Date.now());setRefreshing(false);}
    }
    void load();
    return ()=>{live=false;};
  },[refresh,needFull]);
  // Prepare the dispatch grid during idle time, never before the first dashboard paint.
  useEffect(()=>{
    if(!data||!hosted)return;
    const state=data.state;
    const warmCns=()=>{if(!document.hidden)workspaceSearch(workspaceIndex(state,false));};
    const warmDispatch=()=>{if(!document.hidden)prepareDispatchRegister(state.rows);};
    if(typeof window.requestIdleCallback==="function"){
      const cns=window.requestIdleCallback(warmCns,{timeout:2000});
      const dispatch=window.requestIdleCallback(warmDispatch,{timeout:3000});
      return ()=>{window.cancelIdleCallback(cns);window.cancelIdleCallback(dispatch);};
    }
    const cns=setTimeout(warmCns,700),dispatch=setTimeout(warmDispatch,1500);
    return ()=>{clearTimeout(cns);clearTimeout(dispatch);};
  },[data]);
  const hasWorkspace=!!data;
  useEffect(()=>{
    if(!hasWorkspace||tab!==6||edited)return;
    let live=true;
    async function sync(){
      if(document.hidden)return;
      try{
        const next=await request<Workspace>({op:"read"});
        if(live)set(previous=>previous&&next.state.version>previous.state.version?next:previous);
      }catch(e){if(live)fail(message(e));}
    }
    void sync();
    const timer=setInterval(sync,60000);
    return ()=>{live=false;clearInterval(timer);};
  },[tab,edited,hasWorkspace]);
  const cnsView=tab===0||tab===2||tab===4||tab===5;
  const jobs=sobActive?undefined:data?.state.jobs??(tab===0?dashboardData?.jobs:undefined);
  const dashboardSettings=data?.state.settings??dashboardData?.settings;
  const list=useMemo(()=>jobs?Object.values(jobs).filter(j=>j.active):[],[jobs]);
  const suggest=useMemo(()=>data&&(tab===2||!!opened)?workspaceDateSuggestions(data.state):()=>"",[data,tab,opened]);
  const plainDashboard=tab===0&&basis===heads.indexOf("Dispatch Date")&&!q.trim()&&!Object.values(active).some(v=>v.length)&&!showFilters&&!showColumns;
  const index=useMemo(()=>{
    if(!cnsView||plainDashboard||!dashboardSettings)return new Map<Job,ReturnType<typeof values>>();
    if(data)return workspaceIndex(data.state,podView);
    return new Map(list.map(j=>[j,values(j,dashboardSettings)]));
  },[data,dashboardSettings,list,podView,cnsView,plainDashboard]);
  const currentFY=fiscal(istDay(now).slice(0,7));
  const firstFY=2026;
  const years=Array.from({length:currentFY-firstFY+1},(_,i)=>currentFY-i);
  const selected=selectedMonth(from,to);
  const month=selected&&!years.includes(fiscal(selected))?"custom":selected;
  const [field,setField]=useState("ERP Reconciliation");
  const controls=useMemo(()=>filterData(cnsView?data?.state:undefined,index,headings,active,field,extra,showFilters||showColumns),[data,index,headings,active,field,extra,showFilters,showColumns,cnsView]);
  // Normalize once per data revision rather than joining every column per keystroke.
  const searchIndex=useMemo(()=>workspaceSearch(index),[index]);
  const filtered=useMemo(()=>{
    if(!cnsView)return [];
    if(plainDashboard)return list.filter(j=>{const day=String(j.dispatch??"").slice(0,10);return (!from||day>=from)&&(!to||!!day&&day<=to);});
    const terms=searchTermsFor(q.trim(),[]);
    return list.filter(j=>{
      const row=index.get(j)!,day=String(row[basis]).slice(0,10);
      return (!from||day>=from)&&(!to||!!day&&day<=to)&&
        matchesSearch(searchIndex.get(j)!,terms)&&controls.matches(j);
    });
  },[q,from,to,basis,index,list,controls,searchIndex,cnsView,plainDashboard]);
  const directPending=useMemo(()=>tab===1&&data?pendingDirectTrips(data.state).size:0,[data,tab]);
  const exceptions=tab===4,update=tab===2;
  const ordered=useMemo(()=>tab===2||tab===4||tab===5?filtered.filter(j=>{
    if(drill&&!drill.keys.has(keyOf(j)))return false;
    if(tab===5&&movement&&(movement==="Secondary"?j.origin!=="TVPB":j.code!==movement))return false;
    if(exceptions)return mismatch(j);
    if(update){
      if(secondaryView?j.concern!=="Secondary":j.code!==category)return false;
      if(stage==="Pending CNS")return pending(j);
      if(stage==="CNS Created")return !pending(j);
    }
    return true;
  }).sort((a,b)=>{
    const x=index.get(a)![sort],y=index.get(b)![sort];
    return (desc?-1:1)*compareCells(x,y);
  }):[],[filtered,drill,movement,exceptions,update,secondaryView,category,stage,index,sort,desc,tab]);
  const approvable=useMemo(()=>exceptions&&data?.rights.role==="Admin"?bulkCandidates(ordered,active):[],[exceptions,data?.rights.role,ordered,active]);
  const exported=useMemo(()=>tab===5&&mode==="All"?[...list].sort((a,b)=>(desc?-1:1)*compareCells(index.get(a)![sort],index.get(b)![sort])):ordered,[tab,mode,list,index,sort,desc,ordered]);
  const exportList=useMemo(()=>tab===5&&data?pick(report,exported,data.state.settings):[],[tab,data,report,exported]);
  function openActivity(name:string,items:ActivityRecord[]){
    // Activity is independent of dispatch date. Drill down to exactly the
    // selected CNS identities, including older dispatches, using CNS Date.
    const dates=items.map(j=>j.created).sort();
    search("");filter({});setMovement("");date(heads.indexOf("CNS Date"));
    setRange({from:dates[0]||"",to:dates.at(-1)||""});go(0);
    choose(9);scope("Filtered");focus({name,keys:new Set(items.map(j=>businessKey(j.trip,j.code)))});
    setBulkOpen(false);setStaging(null);toggleFilters(false);toggleColumns(false);view(5);setNeedFull(true);
  }
  const count=Object.values(active).flat().length;
  function filterBar(complete:boolean){
    return <section className="panel quick-filters cn-filterbar" aria-label="CNS filters" aria-busy={!complete||refreshing}>
        <div className="filter-inputs" inert={!complete}>
        <div className="cn-search"><Search size={15}/><input aria-label="Search CNS" title="Search trip, load, carrier, CNS or dealer" placeholder="Trip or CNS" type="search" value={q} onChange={e=>{search(e.target.value);go(0);}}/></div>
        {update&&<label>Status<select aria-label="CNS status" value={stage} onChange={e=>{showStage(e.target.value);go(0);}}><option>Pending CNS</option><option>CNS Created</option><option>All statuses</option></select></label>}
        <label>Date basis<select aria-label="CNS date basis" value={basis} onChange={e=>{(secondaryView||movement==="Secondary"?setSecondaryBasis:podView?setOnwardBasis:date)(+e.target.value);go(0);}}>{[3,4,cnsDate,24].map(k=><option key={k} value={k}>{headings[k]}</option>)}</select></label>
        {tab===0&&<label>Month<select aria-label="Dashboard month" title="Filter by month" value={month} onChange={e=>{
          const value=e.target.value;
          setRange(value?monthRange(value):{from:"",to:""});
          focus(undefined);go(0);
        }}>
          <option value="">All months</option>
          {month==="custom"&&<option value="custom" disabled>Custom dates</option>}
          {years.map(y=><optgroup key={y} label={"FY "+fyName(y)}>
            {fyMonths(y).map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}
          </optgroup>)}
        </select></label>}
        <DateFields from={from} to={to} change={next=>{setRange(next);go(0);}}/>
        <div className="filter-actions">
          <button type="button" className="outline" aria-expanded={showFilters} aria-controls="cn-filter-fields" onClick={()=>{if(!data)setNeedFull(true);toggleFilters(!showFilters);}}><SlidersHorizontal size={15}/>Filters{count?" ("+count+")":""}</button>
          <button className="link" onClick={clearFilters}>Clear filters</button>
        </div>
        </div>
        <div className="filter-shortcuts" inert={!complete}>
          <PeriodShortcuts calendarMonth today={istDay(now)} from={from} to={to} change={next=>{
            const current=currentMonthIST(now);
            setRange(next.from===current.from&&next.to===current.to?undefined:next);focus(undefined);go(0);
          }}/>
          {!update&&<OriginShortcuts value={active["Dispatched From"]?.join(",")??""}
            change={origin=>{filter({...active,"Dispatched From":origin?[origin]:[]});go(0);}}/>}
          <small role="status">{complete?`${(tab===0?filtered:tab===5?exportList:ordered).length.toLocaleString("en-IN")} of ${list.length.toLocaleString("en-IN")} ${list.length===1?"requirement":"requirements"}`:`${startup?.jobs.length.toLocaleString("en-IN")??""} requirements · Loading filters…`}</small>
        </div>
      {refreshing&&complete&&<small role="status">Refreshing dashboard…</small>}
      {!complete&&error&&<button className="link" onClick={()=>{fail("");setNeedFull(true);reload(n=>n+1);}}>Retry full filters</button>}
      </section>;
  }
  if(sobActive&&(hosted||data)){
    const snapshots=hosted?sobSnapshots:localSob;
    const sobNavigate=(i:number)=>{
      if(data){navigate(i);return;}
      view(i);focus(undefined);setSobImport(false);
      if(i!==0&&i!==8)setNeedFull(true);
      fail("");
    };
    return <CnsShell {...session} page={tab} navigate={sobNavigate} actions={<button className="icon" aria-label="Refresh SOB" title="Refresh SOB" disabled={hosted?sobBusy:refreshing} onClick={()=>{
      if(hosted)refreshSob(n=>n+1);else reload(n=>n+1);
    }}><RefreshCw size={15}/></button>}>
      <div className="cn cn-stack">
        {!!edited&&<div role="status" className="draft-notice">{edited} unsaved CNS entries <button className="link" onClick={()=>sobNavigate(2)}>Return to edits</button></div>}
        {sobError?<p className="error" role="alert">{sobError} <button className="link" onClick={()=>refreshSob(n=>n+1)}>Retry</button></p>:null}
        {snapshots?<><SobDashboard snapshots={snapshots} today={istDay(now)} goImport={()=>{sobNavigate(1);setSobImport(true);}}/>{sobBusy&&<small role="status">Refreshing SOB reports…</small>}</>:!sobError&&<div className="loading" role="status" aria-label="Loading SOB reports"><div/><div/></div>}
      </div>
    </CnsShell>;
  }
  if(!data)return <CnsShell {...session} page={tab} navigate={i=>{
    view(i);focus(undefined);if(i!==0&&i!==8){setNeedFull(true);if(error){fail("");reload(n=>n+1);}}
  }} actions={<div className="cn-actions">
    <button className="icon" aria-label="Reload CNS" title="Refresh" disabled={refreshing} onClick={()=>{fail("");if(!startup)setNeedFull(true);reload(n=>n+1);}}><RefreshCw size={15}/></button>
    {tab===0&&<button className="outline" onClick={()=>{choose(2);scope("Filtered");focus(undefined);view(5);setNeedFull(true);}}><Download size={15}/>Export</button>}
  </div>}>
    {error&&<p role="alert" className="error">{error} <button className="link" onClick={()=>{fail("");reload(x=>x+1);}}>Retry</button></p>}
    {startup&&startup.month===monthStart.slice(0,7)&&tab===0?<div className="cn cn-stack">
      {filterBar(!!dashboardData)}
      {needFull&&<small role="status">Loading full workspace for advanced filters…</small>}
      <Dashboard jobs={dashboardData?filtered:startup.jobs} activityJobs={dashboardData?list:startup.jobs} now={now} revision={dashboardData?.version??refresh} openActivity={openActivity} open={(name,items)=>{choose(dashboardReport(name));focus({name,keys:new Set(items.map(keyOf))});scope("Filtered");view(5);setNeedFull(true);}}/>
    </div>:!error&&<div className="loading" role="status" aria-label="Loading workspace"><div/><div/></div>}
    </CnsShell>;
  const {state,rights}=data,s=state.settings;
  const save=async(cmd:Command)=>{
    if(refreshing)throw new Error("Workspace is refreshing. Please retry shortly.");
    const result=await request<Workspace>({version:state.version,...cmd});
    if(cmd.op==="manual"||cmd.op==="correct")edit(previous=>{
      const remaining={...previous};
      for(const row of cmd.rows??[])delete remaining[businessKey(row.fields.trip,row.fields.code)];
      return remaining;
    });
    const log=result.state.logs[0];
    set(result);clock(Date.parse(log.at));
    if(cmd.op==="sob"){setSobSnapshots(undefined);refreshSob(n=>n+1);}
    const summary=cmd.op==="repairSecondaryDates"?log.updated+" dispatch dates corrected · "+log.ignored+" protected or unmatched records skipped":cmd.op==="approveMismatchField"?log.updated+" field approvals · "+log.matched+" ERP matched · "+log.unmatched+" still have differences":cmd.op==="review"?(log.matched?"Review saved. ERP matched.":"Review saved. Differences remain.") :cmd.source==="IMP-06"&&log.filled!==undefined
      ?"ERP reconciliation complete · "+log.filled+" filled · "+log.held+" held for review"
      :cmd.op==="export"?"Prepared "+cmd.file:cmd.op==="verify"?"Reconciliation complete":log.status==="Review"?"Saved with issues to review":"Saved";
    notify([summary,cmd.source==="IMP-06"||cmd.op==="verify"?log.matched+" matched · "+log.unmatched+" unmatched · "+log.rejected+" rejected":cmd.op==="commit"?log.inserted+" added, "+log.updated+" updated, "+log.ignored+" skipped":"",result.mailNotice].filter(Boolean).join(" · "));
  };
  const verifyAllowed=canImport(rights,"IMP-06")&&(rights.role!=="Operations"||rights.update);
  const canWrite=canEdit(rights);
  function clearFilters(){
    search("");setRange({from:"",to:""});filter({});focus(undefined);setMovement("");go(0);
    toggleFilters(false);
  }
  function navigate(i:number){
    // A complete verified snapshot is already present; switching tabs is local.
    if(i===0&&drill?.name.startsWith("CNS Created · ")){date(heads.indexOf("Dispatch Date"));setRange(undefined);}
    setSobImport(false);setBulkOpen(false);setStaging(null);setDispatchView(8);setLegacyDispatch(undefined);setMovement("");
    focus(undefined);view(i);go(0);notify("");fail("");toggleFilters(false);toggleColumns(false);
    if(i===5){choose(exceptions?13:reportOptions[0]);scope("Filtered");}
  }
  function selectReport(id:number){
    if(id===report)return;
    const specific=({3:"1068",4:"1070",5:"1069",6:"Secondary"} as Record<number,string>)[id];
    if(movement&&specific&&movement!==specific)setMovement("");
    choose(id);focus(undefined);go(0);
  }
  async function generate(format:string,id=report,items=exportList,selection=mode){
    wait(true);fail("");
    try{
      const name=reportNames[id];
      const records=id===13&&selection==="Filtered"?items.map(j=>({...j,differences:reviewRows(j,active).map(r=>r.difference)})):items;
      const out=exportSheets(id,records,state,selection==="All");
      const {download,csv,workbook}=await import("../lib/cns-export");
      const blob=format==="xlsx"?new Blob([await (await workbook(out,now)).xlsx.writeBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}):
        format==="csv"?new Blob([csv(out[0])],{type:"text/csv;charset=utf-8"}):null;
      await save({op:"export",file:name+"."+format,reason:selection+" · "+items.length+" requirements"});
      if(blob)download(blob,name+"."+format);else await printReports(out,now);
    }catch(e){fail(message(e));}finally{wait(false);}
  }
  async function submit(keys:string[]){
    fail("");notify("");
    const rows=keys.map((k,i)=>{
      const draft=drafts[k],job=state.jobs[k];
      const created=enteredDate(draft?.created??(job?suggest(job):""));
      const fields:Fields={...draft,created};
      return {line:i+1,fields};
    });
    const invalid=rows.find(r=>!r.fields.created||r.fields.created>istDay(now)||!r.fields.cns?.trim());
    if(invalid){fail("Trip "+invalid.fields.trip+" needs a CNS number and a valid date (DD-MMM-YYYY) no later than today.");return;}
    if(!confirm("Save manual CNS details for "+keys.length+" requirement(s)?"))return;
    wait(true);
    try{
      await save({op:"manual",rows});
    }catch(e){fail(message(e));}finally{wait(false);}
  }
  const fieldCounts=exceptions?mismatchFieldCounts(ordered):[];
  const preview=tab===5?exportList:ordered;
  const pageSize=30,max=Math.max(0,Math.ceil(preview.length/pageSize)-1),p=Math.min(page,max),chunk=preview.slice(p*pageSize,(p+1)*pageSize);
  const visible=secondaryView?secondaryCols:regularCols,columns=secondaryView?setSecondaryCols:setRegularCols;
  const priority=update?[14,15,cnsDate,cnsNumber,cnsStatus].filter(k=>visible.includes(k)):[14,8,cnsNumber,cnsDate,erpColumn];
  const displayed=[...new Set([...priority,...visible,...(drill?.name==="Non Eligible CNS"?[dependenciesColumn,heads.indexOf("Freight Source")]:[])])];
  const {labels,source:rawData}=controls;
  function cell(j:Job,k:number,i:number){
    const key=keyOf(j),draft=drafts[key];
    if(k===14)return <button className="link" onClick={()=>expand(j)}>{j.trip}</button>;
    if(k===0)return p*pageSize+i+1;
    if(j.secondaryInfo){
      const info=j.secondaryInfo;
      if(k===23)return <span title="TVPFret Secondary · TRIP → SEC_FRET_AMT">{j.amount===null?"Freight Pending":inr(j.amount/100)}</span>;
      if(k===11&&info.dealerCode)return <div>{j.consignee||"—"}<div><small>Dealer {info.dealerCode}</small></div></div>;
      if(k===9&&info.erpCustomer)return <div>{info.erpCustomer}<div><small>Primary TPT · {j.primary}</small></div></div>;
    }
    if(k===23&&j.amount!==null)return inr(j.amount/100);
    if(update&&[cnsNumber,cnsDate].includes(k)&&canWrite&&canRecordCns(j)){
      const label=headings[k]+" "+j.trip+" "+(j.code||j.origin);
      const suggested=displayDate(suggest(j));
      function change(value:string){
        edit(previous=>{
          const next:Fields={...previous[key],trip:j.trip,code:j.code,[k===cnsNumber?"cns":"created"]:value};
          if(next.created===suggested)delete next.created;
          const all={...previous};
          if(!next.cns&&next.created===undefined)delete all[key];else all[key]=next;
          return all;
        });
      }
      return k===cnsDate?<CnsDate label={label} max={istDay(now)} value={draft?.created??suggested} onChange={change} disabled={busy}/>:
        <input aria-label={label} type="text" maxLength={90} disabled={busy} value={draft?.cns??""} onChange={e=>change(e.target.value)}/>;
    }
    const v=index.get(j)![k];
    if(update&&k===cnsDate&&!j.created&&suggest(j))return <span className="cn-unsaved-date" title="Source date · Unsaved">{displayDate(suggest(j))}</span>;
    if(headings[k].includes("Date"))return displayCell(headings[k],String(v))||"—";
    if(k===cnsStatus&&(j.origin==="TVPB"||j.code==="1070"||update&&!j.cns)&&j.issues.length)return <div>
      <span className={"badge"+(j.cns?" positive":"")}>{j.status}</span>
      {j.issues.filter(x=>x.toLowerCase()!==j.status.toLowerCase()).map(x=><div key={x}><small>{x==="TVP address"?j.tvp+" address pending":x}</small></div>)}
    </div>;
    if([cnsStatus,erpColumn].includes(k))return <span className={"badge "+(k===erpColumn&&j.erpError?"prod-red":ready(j)||j.cns?"positive":"")}>{v}</span>;
    return v===""?"—":v;
  }
  function rowActions(j:Job){
    const canCorrect=(update||exceptions)&&rights.role==="Admin"&&!!j.cns;
    return <td>
      {update&&canWrite&&canRecordCns(j)&&<button className="primary" disabled={busy||!drafts[keyOf(j)]} onClick={()=>submit([keyOf(j)])}>Save</button>}
      {canCorrect&&<button className="primary" title={"Update CNS for trip "+j.trip} disabled={busy} onClick={()=>expand(j,true)}>Update</button>}
      {" "}<button className="link" onClick={()=>expand(j)}>{exceptions?"Review":"Details"}</button>
    </td>;
  }
  return <CnsShell {...session} page={tab} navigate={navigate} actions={
      <div className="cn-actions"><time className="business-day" dateTime={istDay(now)}>
        {displayDate(istDay(now)).replaceAll("-"," ")} · FY {fyName(currentFY)}
      </time><button className="icon" aria-label="Reload CNS" title="Refresh" disabled={refreshing} onClick={()=>{
        if(Object.keys(drafts).length&&!confirm("Discard unsaved entries and reload?"))return;
        edit({});fail("");setNeedFull(true);reload(n=>n+1);
      }}><RefreshCw size={15}/></button>
      {(tab===1||exceptions)&&verifyAllowed&&<button className="primary" disabled={busy} onClick={async()=>{
        if(!confirm("Recheck saved CNS against stored ERP data? Enabled Outlook automation may submit newly matched records."))return;
        wait(true);fail("");try{await save({op:"verify"});}catch(e){fail(message(e));}finally{wait(false);}
      }}>Re-run reconciliation</button>}
      {tab<5&&tab!==1&&<button className="outline" aria-label="Export" title="Export" onClick={()=>{navigate(5);if(update){setMovement(category);choose(stage==="Pending CNS"?7:stage==="CNS Created"?9:secondaryView?6:category==="1069"?5:category==="1070"?4:3);}else choose(exceptions?13:2);}}><Download size={15}/>Export</button>}</div>
    }><div className="cn cn-stack">
    {!!edited&&<div className="draft-notice" role="status">
      <span>{edited} unsaved CNS {edited===1?"entry":"entries"}</span>
      {!update&&<button className="link" onClick={()=>navigate(2)}>Return to edits</button>}
      <button className="link" disabled={busy} onClick={()=>{if(confirm("Discard all unsaved CNS entries?"))edit({});}}>Discard edits</button>
    </div>}
    {notice&&!error&&<div className="prod-saved cn-popup" role="status">{notice}<button className="icon" aria-label="Dismiss notification" onClick={()=>notify("")}><X size={16}/></button></div>}
    {error&&<p role="alert" className="error">{error}</p>}
    {tab===7?<section className="cn-stack">
      <div className="panel cn-stack billing-reports"><h2>Billing reports</h2><p>Only newly created, ERP-matched CNS appear in the email. Both attachments include consolidated matched records and exclude freight amounts.</p>
      <div className="cn-tools"><strong>{list.filter(matchedForBilling).length} ERP-matched CNS</strong></div>
      <div className="cn-tools">{["Monthly","Financial Year"].map(period=><button key={period} className="outline" disabled={busy} onClick={async()=>{
        wait(true);fail("");try{
          const month=istDay(now).slice(0,7),year=fiscal(month);
          const items=list.filter(j=>matchedForBilling(j)&&(period==="Monthly"?j.created.startsWith(month):fiscal(j.created.slice(0,7))===year));
          const {workbook,download}=await import("../lib/cns-export");
          const file=await (await workbook(sharedCnsSheets(items,reportEvidence(Object.values(state.rows),state.settings.branch)),now,true)).xlsx.writeBuffer();
          download(new Blob([file],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),"MSIL_CNS_"+(period==="Monthly"?month:"FY_"+year+"-"+(year+1))+".xlsx");
        }catch(e){fail(message(e));}finally{wait(false);}
      }}><FileSpreadsheet size={16}/>Download {period} Excel</button>)}</div></div>
      {rights.role==="Admin"?<Outlook revision={state.version} notify={notify}/>:<p>Only administrators can configure Outlook delivery.</p>}
    </section>:tab===6?<>{dispatchView!==8&&<div className="cn-tools"><button className="link" onClick={()=>{setStaging(null);setDispatchView(8);}}>Back to Dispatch Data</button></div>}
      {dispatchView===7?<>{!hosted&&rights.role==="Admin"&&<div className="cn-tools">
      {staging?<button className="outline" onClick={()=>setStaging(null)}>Return to monthly import</button>:<>
        <button className="outline" onClick={()=>setStaging("results")}>Reconcile staged files</button>
        <button className="outline" onClick={()=>setStaging("import")}>Add comparison files</button></>}
      <small>Comparison files stay separate until you preview and commit monthly rows.</small></div>}
      {staging==="import"?<HistoryImport results={()=>setStaging("results")}/>:staging==="results"?<HistoricalDispatch state={state} imports={()=>setStaging("import")}/>:<><ImportCentre {...data} save={save} monthlyOnly/><BatchList {...data} save={save}/></>}</>:<DispatchRegister {...data} save={save} imports={()=>setDispatchView(7)}/>}</>:tab===1?legacyDispatch!==undefined?<><div className="cn-tools"><button className="link" onClick={()=>setLegacyDispatch(undefined)}>Back to CNS Data Import</button><strong>Historical operational reconciliation</strong></div><MonthlyWorkspace {...data} tab={legacyDispatch} navigate={i=>i===7?setLegacyDispatch(undefined):setLegacyDispatch(i)} save={save} today={istDay(now)}/></>:<><ImportCentre {...data} save={save} initialSob={sobImport}/>{(rights.role==="Admin"||rights.role==="Operations"&&rights.update)&&directPending>0&&<div className="panel cn-stack"><strong>Direct dealer classification review</strong><p>{directPending} unassigned BID trips have direct-dealer evidence. Review source reports before assigning 1068.</p><button className="outline" disabled={busy||!!edited} onClick={async()=>{if(!confirm("Assign qualifying unassigned direct-dealer trips to 1068? Existing CNS entries will be retained."))return;wait(true);try{await save({op:"directDealers"});}catch(e){fail(message(e));}finally{wait(false);}}}>Classify eligible direct-dealer trips</button></div>}<SecondaryTools {...data} save={save} locked={busy||!!Object.keys(drafts).length}/><details className="cn-setup"><summary><SlidersHorizontal size={17}/>Masters, addresses & import permissions</summary><Masters key={state.version} {...data} save={save}/></details><button className="outline" onClick={()=>setLegacyDispatch(8)}>Historical operational reconciliation</button></>:<>
      {update&&<div className="cn-movements" role="group" aria-label="CNS movement">
        {movements.map(({key,title,route})=><button key={key} aria-pressed={category===key}
          aria-label={title+" - "+route} className={category===key?"primary":"outline"}
          onClick={()=>{chooseCategory(key);go(0);}}>
          <strong>{title}</strong><span>{route}</span>
        </button>)}
      </div>}
      {update&&canWrite&&<details className="panel cn-stack cn-batch-paste"><summary>Paste CNS entries from Excel</summary><p>Copy three columns: Trip No., CNS Number, CNS Date (DD-MMM-YYYY or YYYY-MM-DD). Paste only records in the current movement and filters. Entries become drafts; Save all still requires confirmation.</p><textarea rows={4} aria-label="Excel CNS entries" placeholder={"Trip No.\tCNS Number\tCNS Date"} value={batchPaste} onChange={event=>{setBatchPaste(event.target.value);setPasteMessage("");}}/><div className="cn-tools"><button className="outline" disabled={busy||!batchPaste.trim()} onClick={()=>{const result=parseCnsDrafts(batchPaste,ordered,drafts,istDay(now));if(result.errors.length){setPasteMessage(result.errors.join(" · "));return;}edit(previous=>({...previous,...result.drafts}));setBatchPaste("");setPasteMessage(Object.keys(result.drafts).length+" validated entries added to drafts.");}}>Apply to drafts</button><small role="status">{pasteMessage}</small></div></details>}
      {secondaryView&&<SecondaryTools compact {...data} save={save} locked={busy||!!Object.keys(drafts).length}/>}
      {tab===5&&mode==="All"?<div className="report-scope" role="status">Showing all active records for this report. <button className="link" onClick={()=>{scope("Filtered");go(0);}}>Restore filters</button></div>:<>
      {filterBar(true)}
      {from&&to&&from>to&&<p role="alert" className="error">The start date is later than the end date. <button className="link" onClick={()=>setRange({from:to,to:from})}>Swap dates</button></p>}
      {showFilters&&<FieldFilters data={controls} list={list} field={field} select={setField} active={active} change={v=>{filter(v);go(0);}} close={()=>toggleFilters(false)}/>}
      {!!count&&<div className="filter-tags">{Object.entries(active).flatMap(([key,values])=>values.length>4?
        [<button key={key} aria-label={"Remove all "+key+" filters"} onClick={()=>{filter({...active,[key]:[]});go(0);}}>{key} · {values.length} selected<X size={13}/></button>]:
        values.map(value=>
        <button key={JSON.stringify([key,value])} aria-label={"Remove "+key+" "+value}
          onClick={()=>{filter({...active,[key]:values.filter(v=>v!==value)});go(0);}}>
          {key} · {value||"Blank"}<X size={13}/></button>))}</div>}
      {drill&&mode==="Filtered"&&<div className="cn-tools"><strong>{drill.name}</strong>{drill.name==="Non Eligible CNS"&&(rights.role==="Admin"||rights.role==="Operations"&&rights.update)&&<button className="outline" disabled={busy||!!edited} onClick={async()=>{if(!confirm("Recalculate freight for all existing requirements from stored source reports? CNS numbers and dates will be retained."))return;wait(true);fail("");try{await save({op:"reprocessFreight"});focus(undefined);choose(20);}catch(e){fail(message(e));}finally{wait(false);}}}>Reprocess stored freight</button>}{drill.name==="Non Eligible CNS"&&<button className="outline" disabled={busy||!ordered.length} onClick={()=>generate("xlsx",20,ordered,"Filtered")}>Download non-eligible Excel</button>}<button className="link" onClick={()=>focus(undefined)}>Remove selection</button></div>}
      </>}
      {tab===0?<>{!list.length?<section className="panel cn-start"><FileUp size={24}/><div><h3>No CNS requirements yet</h3>
        <p>Import monthly trips first, then add the corresponding TVPFret report.</p></div>
        <button className="primary" onClick={()=>navigate(1)}>Open CNS Data Import <ChevronRight size={15}/></button></section>
        :!filtered.length&&<section className="panel cn-start"><Search size={20}/><div><h3>No trips match these filters</h3><p>Check the date range or show all {list.length.toLocaleString("en-IN")} requirements.</p></div>
          <button className="outline" onClick={clearFilters}>Show all dates and trips</button></section>}
        <Dashboard jobs={filtered} activityJobs={list} now={now} revision={state.version} openActivity={openActivity} open={(name,items)=>{navigate(5);choose(dashboardReport(name));focus({name,keys:new Set(items.map(keyOf))});}}/>
      </>:<>
        {tab===5&&<>
          {movement&&mode==="Filtered"&&<button className="link report-movement" onClick={()=>{setMovement("");go(0);}}>Movement · {movement} <X size={14}/></button>}
          <div className="report-tabs" role="group" aria-label="Report categories">
            {[
              {label:"Movement reports",ids:[3,4,5,6]},
              {label:"CNS status",ids:[7,9,20,21,2]},
              {label:"ERP verification",ids:[12,13,18,22]},
              {label:"Productivity summary",ids:[15]},
            ].map(({label,ids})=><button key={label} aria-pressed={ids.includes(report)}
              onClick={()=>{if(!ids.includes(report))selectReport(ids[0]);}}>{label}</button>)}
          </div>
          <section className="panel cn-stack cn-export">
            <div className="cn-report-heading" aria-live="polite"><div><h2>{reportNames[report]}</h2><small>{mode==="All"?"All active requirements · filters ignored":drill?"Selected records · "+drill.name:"Current filters"}</small></div><strong>{exportList.length.toLocaleString("en-IN")} records</strong></div>
            <div className="cn-tools">
              <label>Report<select value={report} onChange={e=>selectReport(+e.target.value)}>{reportOptions.map(i=><option key={i} value={i}>{reportNames[i]}</option>)}</select></label>
              <label>Scope<select value={mode} onChange={e=>{scope(e.target.value);go(0);}}><option>Filtered</option><option>All</option></select></label>
              {["xlsx","csv","pdf"].map((f,i)=><button key={f} className={i?"outline":"primary"} disabled={busy||!exportList.length} onClick={()=>generate(f)}>{i===0?<FileSpreadsheet size={16}/>:i===2?<Printer size={16}/>:<Download size={16}/>}{["Download Excel","CSV · first sheet","Print / save PDF"][i]}</button>)}
            </div>
          </section>
          <details><summary>Source exports</summary>
            <select aria-label="Export source" value={source} onChange={e=>pickSource(e.target.value as Source)}>{Object.entries(sourceNames).filter(([k])=>k!=="BULK").map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
            <SourceData key={source} source={source} state={state} save={save}/></details>
        </>}
        {exceptions&&fieldCounts.length>0&&<section className="panel cn-stack"><h3>Mismatch field priorities</h3><p>Selected requirements by mismatched field. Choose a field to review it; no automatic approval is performed.</p><div className="cn-insight-buttons">{fieldCounts.map(({field,count})=><button key={field} className="outline" onClick={()=>{filter({...active,"Mismatch Field":[field]});setField("Mismatch Field");go(0);}}>{field} <strong>{count}</strong></button>)}{active["Mismatch Field"]?.length>0&&<button className="link" onClick={()=>{filter({...active,"Mismatch Field":[]});go(0);}}>Clear field selection</button>}</div></section>}
        <div className="panel flush cn-register">
        <div className="cn-record-tools">
          <strong>{preview.length.toLocaleString("en-IN")} {preview.length===1?"record":"records"}</strong>
          {exceptions&&<span className="cn-branch">{s.branch}</span>}
          {update&&<>
            {canWrite&&<button className="primary" aria-label={"Save All Edited Records ("+edited+")"} disabled={busy||!edited} onClick={()=>submit(Object.keys(drafts))}><SaveIcon size={15}/>Save all{edited?" ("+edited+")":""}</button>}
            <button className="outline" disabled={busy||!ordered.some(pending)} onClick={()=>generate("xlsx",7,ordered.filter(pending),"Filtered")}><Download size={15}/>Export pending Excel</button>
          </>}
          {exceptions&&rights.role==="Admin"&&<button className="primary" disabled={busy||!!edited||!approvable.length} onClick={()=>setBulkOpen(true)}>Bulk approve field</button>}
          {exceptions&&<button className="outline" disabled={busy||!ordered.length} onClick={()=>generate("xlsx",13,ordered,"Filtered")}>Export mismatches</button>}
          {!exceptions&&<button className="outline" aria-expanded={showColumns} aria-controls="cn-column-fields" onClick={()=>{findColumn("");toggleColumns(!showColumns);}}><Columns3 size={15}/>Columns</button>}
        </div>
        {!exceptions&&showColumns&&<div id="cn-column-fields">
          <div className="column-picker-header">
            <input type="search" aria-label="Find a column" placeholder="Find a column" value={columnSearch} onChange={e=>findColumn(e.target.value)}/>
            <small role="status">{headings.filter(matchesColumn).length} standard · {[...labels].filter(matchesColumn).length} source</small>
            <button className="outline" onClick={()=>{findColumn("");toggleColumns(false);}}>Done</button>
          </div>
          <div className="cn-fields">{headings.map((h,k)=>matchesColumn(h)&&<label key={k}><span><input type="checkbox" disabled={k===14||!update&&[8,cnsNumber,cnsDate,erpColumn].includes(k)} checked={displayed.includes(k)} onChange={e=>columns(e.target.checked?[...visible,k]:visible.filter(x=>x!==k))}/> {h}</span></label>)}</div>
          <details key={columnSearch.trim()?"search":"browse"} open={columnSearch.trim()?true:undefined}><summary>Additional source fields</summary><div className="cn-fields">{[...labels].filter(matchesColumn).map(h=><label key={h}><span><input type="checkbox" checked={extra.includes(h)} onChange={e=>rawCols(e.target.checked?[...extra,h]:extra.filter(x=>x!==h))}/> {h}</span></label>)}</div></details>
        </div>}
        <div className="scroll cn-table" role="region" tabIndex={0} aria-label={exceptions?"Scrollable CNS mismatches":"Scrollable CNS requirements"}><table aria-label={exceptions?"CNS mismatches":"CNS requirements"}><thead><tr>
          {exceptions?[...mismatchHeaders,"Review Decision"].map(h=><th key={h}>{h}</th>):<>
            {displayed.map(k=><th key={k}><button onClick={()=>{reverse(k===sort&&!desc);order(k);go(0);}}>{update&&category==="1069"&&[13,15].includes(k)?headings[k]+" · Second leg":headings[k]} {sort===k?(desc?"↓":"↑"):""}</button></th>)}
            {extra.map(h=><th key={h}>{h}</th>)}</>}<th>Action</th></tr></thead>
          <tbody>{chunk.map((j,i)=>exceptions?reviewRows(j,active).map(({cells:row},n)=><tr key={keyOf(j)+n}>{row.map((v,k)=><td key={k}>{v||"—"}</td>)}{rowActions(j)}</tr>):
            <tr key={keyOf(j)}>{displayed.map(k=><td key={k}>{cell(j,k,i)}</td>)}
            {extra.map(h=><td key={h}>{[...rawData.get(j.trip)?.get(h)??[]].join(" · ")||"—"}</td>)}
            {rowActions(j)}</tr>)}</tbody>
        </table></div>
        {!chunk.length&&<Empty>{exceptions?"No mismatches found.":"No matching requirements."}
          {tab===5&&mode==="Filtered"&&<button className="link" onClick={()=>{scope("All");go(0);}}>Show all records for this report</button>}
        </Empty>}
        <div className="toolbar between"><button className="outline" disabled={!p} onClick={()=>go(p-1)}>Previous</button><small>Page {p+1} of {max+1}</small><button className="outline" disabled={p===max} onClick={()=>go(p+1)}>Next</button></div></div>
      </>}
    </>}
    {exceptions&&bulkOpen&&rights.role==="Admin"&&<BulkMismatchReview key={state.version} candidates={approvable} version={state.version} save={save} close={()=>setBulkOpen(false)}/>}
    {opened&&<Trip j={opened.job} quickUpdate={opened.quickUpdate} suggested={suggest(opened.job)} draft={drafts[keyOf(opened.job)]} close={()=>setOpened(undefined)} save={save} workspace={data} now={now}/>}
  </div></CnsShell>;
}




