import {useEffect,useState} from "react";
import {ShieldCheck} from "lucide-react";
import {accessKeys,featureLabels,type AccessFlags,type OperatorAccess} from "../lib/feature-access";
import {api,message} from "./ui";
function request(input:object){return api<{operators:OperatorAccess[]}>("workspace",{action:"cns",...input});}
export function FeatureAccess(){
  const [team,setTeam]=useState<OperatorAccess[]>();
  const [member,choose]=useState("");
  const [busy,wait]=useState(false),[error,fail]=useState(""),[notice,notify]=useState("");
  useEffect(()=>{let live=true;request({op:"featureTeam"}).then(d=>{if(live){setTeam(d.operators);choose(d.operators[0]?.member??"");}}).catch(e=>{if(live)fail(message(e));});return()=>{live=false;};},[]);
  const user=team?.find(a=>a.member===member);
  async function save(form:HTMLFormElement,target:OperatorAccess){
    const data=new FormData(form),rights=Object.fromEntries(accessKeys.map(key=>[key,data.has(key)])) as AccessFlags;
    wait(true);fail("");notify("");
    try{const next=await request({op:"featureGrant",member:target.member,rights});setTeam(next.operators);notify("Feature permissions saved.");}
    catch(e){fail(message(e));}finally{wait(false);}
  }
  return <section className="feature-access" aria-label="Feature access">
    <h3><ShieldCheck size={18}/>Feature access</h3>
    <small>Operations accounts · Dashboard and record viewing remain available. Admin access is unrestricted.</small>
    {!team&&!error&&<p role="status">Loading permissions…</p>}
    {team?.length===0&&<p>No active Operations accounts.</p>}
    {!!team?.length&&<><label>Operations user<select value={member} disabled={busy} onChange={e=>{choose(e.target.value);notify("");fail("");}}>
      {team.map(a=><option key={a.member} value={a.member}>{a.name}</option>)}
    </select></label>
    {user&&<form key={user.member+accessKeys.map(k=>Number(user[k])).join("")} onSubmit={e=>{e.preventDefault();void save(e.currentTarget,user);}}>
      <fieldset disabled={busy} className="feature-switches">
        <legend>Enabled features</legend>
        {accessKeys.map(key=><label key={key} className="feature-switch">
          <span>{featureLabels[key]}</span><span className="feature-toggle"><input type="checkbox" role="switch" name={key} defaultChecked={user[key]} aria-label={featureLabels[key]}/><span aria-hidden="true" className="feature-toggle-status"/></span>
        </label>)}
      </fieldset>
      <small>ERP reconciliation also requires imported-record update access. ERP import can fill blank CNS entries.</small>
      <button className="primary" disabled={busy}>{busy?"Saving…":"Save feature access"}</button>
    </form>}</>}
    {error&&<p role="alert" className="error">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
  </section>;
}
