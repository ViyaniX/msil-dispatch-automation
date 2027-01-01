import {useEffect,useState} from "react";
import {CheckCircle2,Clock3,CloudOff,RefreshCw,ShieldAlert} from "lucide-react";

export function WorkspaceStatus({verifiedAt,now,expires,refreshing,refreshFailed}:{verifiedAt:number;now:number;expires:number;refreshing:boolean;refreshFailed:boolean}){
  const [offline,setOffline]=useState(false);
  useEffect(()=>{
    const update=()=>setOffline(!navigator.onLine);
    const frame=requestAnimationFrame(update);
    window.addEventListener("online",update);window.addEventListener("offline",update);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener("online",update);window.removeEventListener("offline",update);};
  },[]);
  const old=verifiedAt>0&&now-verifiedAt>5*60*1000;
  const warning=offline||refreshFailed||old;
  const time=verifiedAt?new Date(verifiedAt).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"}):"";
  return <div className="workspace-state">
    <div className="workspace-sync" data-state={warning?"warning":refreshing?"loading":"ready"} role="status">
      {offline?<CloudOff size={16}/>:refreshing?<RefreshCw size={16}/>:warning?<Clock3 size={16}/>:<CheckCircle2 size={16}/>}
      <span>{offline?"Offline · reconnect before saving":refreshing?"Checking latest records…":refreshFailed?"Refresh failed · showing last verified records":old?"Last verified records · refresh for latest changes":verifiedAt?"Workspace verified":"Preparing workspace"}</span>
      {time&&<time dateTime={new Date(verifiedAt).toISOString()}>Last checked {time} IST</time>}
    </div>
    {expires>now&&expires-now<=120000&&<p className="workspace-session-warning" role="status"><ShieldAlert size={16}/> Session ending soon. Save any pending work before signing in again.</p>}
  </div>;
}
