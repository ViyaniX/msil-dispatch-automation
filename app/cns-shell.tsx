import {useEffect,useRef,useState,type ReactNode} from "react";
import {ChevronRight,FileDown,FileUp,FolderKanban,LayoutDashboard,ClipboardCheck,ChartNoAxesCombined,Search,Table2,Mail,LogOut,Menu,PanelLeft,Truck,UserRound,TriangleAlert,X} from "lucide-react";

import {CompanyLogo} from "./company-logo";
import {Dialog,ThemeButton,usePreference} from "./ui";
import {useMotionCue,useMotionRef,useMotionPress} from "./ui-motion";
import {Accounts,PasswordSettings} from "./access";
import type {User} from "../lib/permissions";

const cnsPages=[
  {id:0,label:"CNS Productivity Dashboard",Icon:LayoutDashboard},
  {id:2,label:"CNS Created Data Update",Icon:ClipboardCheck},
  {id:4,label:"Mismatch Report",Icon:TriangleAlert},
  {id:5,label:"Reports & Export",Icon:FileDown},
  {id:7,label:"CNS Email Reporting",Icon:Mail},
  {id:1,label:"CNS Data Import",Icon:FileUp},
  {id:6,label:"Dispatch Data",Icon:Table2},
  {id:8,label:"Target vs Achievement",Icon:ChartNoAxesCombined},
];
export type SessionProps={user:User;logout:()=>Promise<void>};
export function CnsShell({user,logout,page,navigate,actions,children}:SessionProps&{page:number;navigate:(page:number)=>void;actions?:ReactNode;children:ReactNode}){
  const identity=user.username || user.email;
  const [logoutError, setLogoutError] = useState("");
  async function signOut() {
    try { await logout(); }
    catch { setProfile(true); setLogoutError("Sign out failed. Check your connection and retry."); }
  }
  const [dark,toggleTheme]=usePreference("tli-theme","dark","light");
  const [dense,toggleDensity]=usePreference("tli-density","compact","comfortable");
  const [compact,collapse]=usePreference("tli-nav","compact","wide");
  const [expanded,setExpanded] = useState(true);
  const [drawer, toggle] = useState(false);
  const drawerRef=useRef<HTMLElement>(null);
  const drawerTrigger=useRef<HTMLElement|null>(null);
  const shellRef=useRef<HTMLDivElement>(null);
  const navigationStart=useRef<{page:number;at:number}|undefined>(undefined);
  // Local, non-sensitive timing evidence (no telemetry or external requests).
  // Measure ready content rather than the heading or loading skeleton.
  useEffect(()=>{
    const start=navigationStart.current,root=shellRef.current;
    if(!start||!root||start.page!==page)return;
    let frame=0,observer:MutationObserver|undefined;
    const main=root.querySelector("main");
    if(!main)return;
    const ready=()=>{
      if(main.querySelector('.loading[role="status"],[aria-label="Loading SOB reports"]'))return;
      if(page===7&&main.querySelector(".cn-mail-settings")&&!main.querySelector(".cn-mail-settings form")&&!main.querySelector(".cn-mail-settings [role=alert]"))return;
      observer?.disconnect();
      frame=requestAnimationFrame(()=>{
        if(navigationStart.current!==start)return;
        root.dataset.navigationMs=String(Math.round(performance.now()-start.at));
        root.dataset.navigationPage=String(page);
        navigationStart.current=undefined;
      });
    };
    observer=new MutationObserver(ready);observer.observe(main,{subtree:true,childList:true,attributes:true,characterData:true});ready();
    return ()=>{observer?.disconnect();cancelAnimationFrame(frame);};
  },[page]);
  const mainRef=useMotionRef<HTMLElement>(page,"page");
  const headingRef=useMotionRef<HTMLDivElement>(page,"heading");
  const scrimRef=useMotionRef<HTMLButtonElement>(drawer,"scrim",drawer);
  useMotionCue(drawerRef,drawer,"drawer",drawer);
  useMotionPress(shellRef);
  function openDrawer(){
    drawerTrigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    toggle(true);
  }
  // Do not leave the desktop workspace inert after a phone/tablet rotates.
  useEffect(()=>{
    const desktop=window.matchMedia("(min-width:1001px)");
    const closeOnDesktop=()=>{if(desktop.matches)toggle(false);};
    desktop.addEventListener("change",closeOnDesktop);
    return ()=>desktop.removeEventListener("change",closeOnDesktop);
  },[]);
  useEffect(()=>{
    if(!drawer)return;
    const panel=drawerRef.current;
    const frame=requestAnimationFrame(()=>panel?.querySelector<HTMLElement>(".brand button")?.focus());
    const trap=(e:KeyboardEvent)=>{
      if(e.key!=="Tab"||!panel)return;
      const buttons=Array.from(panel.querySelectorAll<HTMLElement>("button:not(:disabled)")).filter(el=>el.getClientRects().length>0);
      const first=buttons[0],last=buttons.at(-1);
      if(!first||!last)return;
      if(e.shiftKey&&(document.activeElement===first||!panel.contains(document.activeElement))){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&(document.activeElement===last||!panel.contains(document.activeElement))){e.preventDefault();first.focus();}
    };
    window.addEventListener("keydown",trap);
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown",trap);
      const trigger=drawerTrigger.current;
      if(trigger?.getClientRects().length)trigger.focus();
    };
  },[drawer]);
  const [profile, setProfile] = useState(false);
  const [finder,setFinder]=useState(false);
  const [query,setQuery]=useState("");
  const [highlight,setHighlight]=useState(0);
  const words=query.toLowerCase().trim().split(/\s+/);
  const matches=cnsPages.filter(({label})=>words.every(word=>label.toLowerCase().includes(word)));
  function findPage(){
    setQuery("");setHighlight(0);setFinder(true);toggle(false);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") toggle(false);
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"&&!document.querySelector("dialog[open]")){
        e.preventDefault();findPage();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function go(p:number,at:number){
    if(p!==page){navigationStart.current={page:p,at};if(shellRef.current){delete shellRef.current.dataset.navigationMs;delete shellRef.current.dataset.navigationPage;}}
    setExpanded(true);
    navigate(p); toggle(false); setProfile(false);setFinder(false);
    window.scrollTo(0,0);
  }

  return <div ref={shellRef} className={"shell" + (compact ? " compact" : "") + (drawer ? " drawer" : "")} data-page={page} data-density={dense?"compact":"comfortable"} data-theme={dark ? "dark" : "light"}>
    <a className="portal-skip" href="#portal-content" tabIndex={drawer?-1:0}>Skip to workspace</a>
    {drawer && <button ref={scrimRef} aria-label="Close menu" className="scrim" tabIndex={-1} onClick={() => toggle(false)}/>}
    <nav className="module-rail" aria-label="Module shortcuts">
      {[
        {id:0,label:"Home",Icon:LayoutDashboard},
        {id:1,label:"Import",Icon:FileUp},
        {id:6,label:"Dispatch",Icon:Table2},
        {id:2,label:"CNS",Icon:ClipboardCheck},
        {id:5,label:"Reports",Icon:ChartNoAxesCombined},
        {id:7,label:"Email",Icon:Mail},
      ].map(({id,label,Icon})=><button key={id} aria-label={"Go to "+label} aria-current={page===id?"page":undefined} onClick={e=>go(id,e.timeStamp)}>
        <Icon size={20}/>{label}
      </button>)}
    </nav>
    <aside id="workspace-navigation" ref={drawerRef} role={drawer?"dialog":undefined} aria-modal={drawer?true:undefined} aria-label="Workspace navigation">
      <div className="brand">
        <CompanyLogo/>
        <div><strong>TLI MSIL Digital</strong></div>
        <button className="icon mobile" aria-label="Close navigation" onClick={() => toggle(false)}><X size={20}/></button>
      </div>
      <button className="page-finder" aria-label="Find a page" aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k" title="Find a page" onClick={findPage}>
        <Search size={16}/><span>Find a page</span><kbd>Ctrl K</kbd>
      </button>
      <nav aria-label="Main navigation">
        <button type="button" id="cns-menu-button" className="cns-menu-button"
          aria-label="CNS Management" title="CNS Management" aria-expanded={expanded}
          aria-controls="cns-options" onClick={()=>setExpanded(open=>!open)}>
          <FolderKanban size={19}/><span>CNS Management</span>
          <ChevronRight className="cns-chevron" size={15}/>
        </button>
        <div id="cns-options" role="group" aria-labelledby="cns-menu-button" hidden={!expanded}>
          {cnsPages.map(({id:key,label,Icon})=>{
            return <button key={label} title={label} aria-label={label}
              aria-current={page===key?"page":undefined} onClick={e=>go(key,e.timeStamp)}>
              <Icon size={17}/><span>{label}</span>
            </button>;
          })}
        </div>
      </nav>
      <div className="side-bottom">
        <div className="fleet" aria-hidden="true"><Truck size={15}/><span>Transport code <b>T335</b></span></div>
        <div className="workspace" title={identity}>
          <span className="db"><UserRound size={18}/></span>
          <div><b>{identity}</b><small>{user.role}</small></div>
          <button className="icon logout" title="Sign out" aria-label="Sign out" onClick={signOut}><LogOut size={18}/></button>
        </div>
      </div>
    </aside>
    <div className="stage" inert={drawer||undefined}>
      <header className="cn-header">
        <div className="flex crumb">
          <button className="icon desktop" title={compact?"Expand sidebar":"Collapse sidebar"} aria-expanded={!compact} aria-controls="workspace-navigation" aria-label="Toggle sidebar" onClick={collapse}><PanelLeft size={19}/></button>
          <button className="icon mobile" aria-label="Open navigation" aria-controls="workspace-navigation" aria-expanded={drawer} onClick={openDrawer}><Menu size={21}/></button>
          <span className="divider"/>
          <span className="suite-section">CNS Management</span>
          <div ref={headingRef} className="portal-heading" aria-live="polite">
            <small>CNS Management</small>
            <h1>{cnsPages.find(p=>p.id===page)?.label}</h1>
          </div>
        </div>
        {actions}
        <div className="flex tools">
          <ThemeButton dark={dark} toggle={toggleTheme}/>
          <button className="avatar" title="My account" aria-label="My account" aria-haspopup="dialog" onClick={() => setProfile(true)}>{identity.slice(0,2).toUpperCase()}</button>
        </div>
      </header>
      <main ref={mainRef} id="portal-content" tabIndex={-1} className="cns-main">
        <div className="suite-heading" aria-live="polite">
          <h1>{cnsPages.find(p=>p.id===page)?.label}</h1>
        </div>
        {children}
      </main>
      <nav className="mobile-dock" aria-label="Quick navigation">
        {[
          {id:0,label:"Dashboard",Icon:LayoutDashboard},
          {id:2,label:"CNS Update",Icon:ClipboardCheck},
          {id:5,label:"Reports",Icon:FileDown}
        ].map(({id,label,Icon})=><button key={id} type="button" aria-current={page===id?"page":undefined} onClick={e=>go(id,e.timeStamp)}>
          <Icon size={20}/><span>{label}</span>
        </button>)}
        <button type="button" aria-label="Open CNS menu" aria-controls="workspace-navigation" aria-expanded={drawer} onClick={openDrawer}>
          <Menu size={20}/><span>Menu</span>
        </button>
      </nav>
    </div>
    {finder&&<Dialog title="Find a page" close={()=>setFinder(false)}>
      <input autoFocus aria-label="Search pages" type="text" placeholder="Search pages" value={query}
        role="combobox" aria-autocomplete="list" aria-expanded={true} aria-controls="finder-results"
        aria-activedescendant={matches.length?"finder-"+matches[highlight].id:undefined}
        onChange={e=>{setQuery(e.target.value);setHighlight(0);}} onKeyDown={e=>{
          if(!matches.length||e.nativeEvent.isComposing)return;
          if(e.key==="Enter"){e.preventDefault();go(matches[highlight].id,e.timeStamp);}
          if(e.key==="ArrowDown"||e.key==="ArrowUp"){
            e.preventDefault();
            const next=(highlight+(e.key==="ArrowDown"?1:-1)+matches.length)%matches.length;
            setHighlight(next);
            document.getElementById("finder-"+matches[next].id)?.scrollIntoView({block:"nearest"});
          }
        }}/>
      <div className="page-results" id="finder-results" role="listbox" aria-label="Pages">{matches.map(({id:i,label,Icon},index)=>{
        return <button key={i} id={"finder-"+i} role="option" aria-selected={index===highlight} tabIndex={-1} onClick={e=>go(i,e.timeStamp)}><Icon size={17}/>{label}<ChevronRight size={16}/></button>;
      })}</div>
      <small role="status">{matches.length?matches.length+" pages · ↑ ↓ to select · Enter to open":"No matching page. Try “import” or “mismatch”."}</small>
    </Dialog>}
    {profile && <Dialog title="My account" close={() => setProfile(false)}>
      <div className="profile-identity"><span aria-hidden="true">{identity.slice(0,2).toUpperCase()}</span>
        <div><strong>{identity}</strong><small>{user.role} · T335</small></div></div>
      <small>Build: {process.env.NEXT_PUBLIC_BUILD_COMMIT || "unverified"}</small>
      <small>Session expires {new Date(user.expires).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})} IST</small>
      <div className="portal-density"><div><strong>Compact tables</strong><small>Show more rows on larger screens</small></div>
        <button type="button" role="switch" aria-label="Compact tables" aria-checked={dense} onClick={toggleDensity}><span/></button></div>
      {user.username && <PasswordSettings logout={logout}/>}
      {user.role==="Admin" && <Accounts user={user}/>}
      {logoutError && <p className="error" role="alert">{logoutError}</p>}
      <button className="primary" onClick={signOut}><LogOut size={16}/>Sign out</button>
    </Dialog>}
  </div>;
}


