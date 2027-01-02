import { useEffect, useRef, useState, type ComponentType, type FormEvent } from "react";
import { ArrowRight, CircleHelp, LoaderCircle, Eye, EyeOff, UserRound, KeyRound, LockKeyhole, Smartphone, ShieldCheck, Truck, UserPlus } from "lucide-react";
import {CompanyLogo} from "./company-logo";
import Image from "next/image";
import carrier from "./carrier.png";
import { normalizePhone, roles, type Account, type Session, type User } from "../lib/permissions";
import { FeatureAccess } from "./feature-access";
import { api, Dialog, hosted, message, ThemeButton, usePreference } from "./ui";
import {useMotionRef,useMotionPress} from "./ui-motion";

export function Access({ Workspace }: { Workspace: ComponentType<{user: User; logout: () => Promise<void>}> }) {
  const [session, setSession] = useState<Session>();
  const [error, fail] = useState("");
  const [help,showHelp]=useState(false);
  const [dark,toggleTheme]=usePreference("tli-theme","dark","light");
  const generation=useRef(0);
  const signingOut=useRef(false);
  const user = session?.user;
  const entranceVisible=!user&&!(hosted&&!session&&!error);
  const entranceRef=useRef<HTMLDivElement>(null);
  const welcomeRef=useMotionRef<HTMLDivElement>(entranceVisible,"welcome",entranceVisible);
  const loginRef=useMotionRef<HTMLDivElement>(entranceVisible,"login",entranceVisible);
  const accessErrorRef=useMotionRef<HTMLDivElement>(error,"notice",entranceVisible&&!!error);
  useMotionPress(entranceRef,entranceVisible);
  function accept(next:Session) {
    generation.current++;
    if (next.user && (!Number.isFinite(next.user.expires) || next.user.expires<=Date.now())) {
      setSession({...next,user:null});
      if(hosted)void api("session",{action:"logout"}).catch(()=>{});
      fail("Your session ended. Sign in to continue.");
      return;
    }
    setSession(next);
    fail(next.notice??"");
  }
  useEffect(() => {
    let active = true;
    const expire = (event?:Event) => {
      if (!active||signingOut.current) return;
      generation.current++;
      setSession(previous=>({...previous,user:null,setup:false}));
      if(hosted)void api("session",{action:"logout"}).catch(()=>{});
      fail(event instanceof CustomEvent&&typeof event.detail==="string"?event.detail:"Your session ended. Sign in to continue.");
    };
    const sync = async () => {
      if(signingOut.current)return;
      if(user&&user.expires<=Date.now()){expire();return;}
      const check=++generation.current;
      try {
        const next = await api<Session>("session",hosted&&!user?{dashboardPrefetch:true}:undefined);
        if (!active || check!==generation.current) return;
        if(user&&!next.user){
          if(hosted){accept({...next,notice:next.notice??"Your session ended. Sign in to continue."});return;}
          return expire();
        }
        if (!user || user.expires !== next.user?.expires || user.email !== next.user.email || user.role !== next.user.role || user.accessKey!==next.user.accessKey) accept(next);
      } catch (err) {
        if (active && check===generation.current) {
          if(hosted&&user)void api("session",{action:"logout"}).catch(()=>{});
          setSession(hosted?{user:null,setup:false,localLogin:true}:undefined);
          fail(err instanceof TypeError?"Can’t reach the sign-in service. Check your connection.":message(err));
        }
      }
    };
    if (!session && !error) void sync();
    if (!user) return ()=>{active=false;};
    // Local tabs share a browser cookie. Only announce sign-out, never send an identity or token.
    const channel=!hosted && typeof BroadcastChannel!=="undefined" ? new BroadcastChannel("tli-signout") : null;
    if (channel) channel.onmessage=expire;
    const timeout = window.setTimeout(expire, Math.max(0,user.expires - Date.now()));
    const poll = window.setInterval(sync,60000);
    const visible=()=>{if(!document.hidden)void sync();};
    const restored=(e:PageTransitionEvent)=>{if(e.persisted)void sync();};
    document.addEventListener("visibilitychange",visible);
    window.addEventListener("pageshow",restored);
    window.addEventListener("focus",sync);
    window.addEventListener("tli-expired",expire);
    return () => {
      active = false;
      channel?.close();
      clearTimeout(timeout);
      clearInterval(poll);
      document.removeEventListener("visibilitychange",visible);
      window.removeEventListener("pageshow",restored);
      window.removeEventListener("focus",sync);
      window.removeEventListener("tli-expired",expire);
    };
  }, [session,user,error]);
  async function logout() {
    if(signingOut.current)return;
    signingOut.current=true;generation.current++;
    try{accept(await api<Session>("session",{action:"logout"}));}
    catch(e){
      if(!hosted)throw e;
      accept({user:null,setup:false,localLogin:true});
      fail("Signed out on this tab. Server revocation could not be confirmed; contact your administrator if needed.");
    }finally{signingOut.current=false;}
    if (!hosted && typeof BroadcastChannel!=="undefined") {
      const channel=new BroadcastChannel("tli-signout");
      channel.postMessage("signed-out");
      channel.close();
    }
  }
  if (user) return <Workspace key={user.email+"|"+user.role+"|"+user.expires+"|"+(user.accessKey??"")} user={user} logout={logout}/>;
  if(hosted&&!session&&!error)return <div className="loading" role="status" aria-label="Checking access"><div/><div/></div>;
  return <div ref={entranceRef} className="shell entrance" data-theme={dark?"dark":"light"}>
    <section className="welcome" aria-label="TLI MSIL Digital">
      <Image className="carrier-scene" src={carrier} alt="Car carrier with the Transystem logo on the cab and Maruti Suzuki on the trailer" unoptimized loading="eager" fetchPriority="high"/>
      <svg className="access-route" viewBox="0 0 480 340" fill="none" aria-hidden="true">
        <path d="M38 0C38 119 345 26 345 155S174 247 174 340" stroke="currentColor" strokeDasharray="5 7"/>
        {[[163,71],[345,155],[234,266]].map(([x,y])=><g key={x} transform={`translate(${x},${y})`}>
          <circle r="13" fill="currentColor" opacity=".19"/><circle r="5" fill="currentColor"/>
        </g>)}
      </svg>
      <div className="welcome-copy" ref={welcomeRef}>
        <span className="access-kicker">CNS Management</span>
        <h1>TLI MSIL Digital</h1>
        <p>Manage dispatches, track CNS records and review reports.</p>
      </div>
      <div className="welcome-footer">
        <Truck size={20}/> Transport code <strong>T335</strong>
        <span className="road-mark" aria-hidden="true"><i/><i/><i/></span>
      </div>
    </section>
    <section className="login" aria-label="Account access">
      <div className="login-tools">
        <button className="access-help" onClick={()=>showHelp(true)}><CircleHelp size={17}/>Sign-in help</button>
        <ThemeButton dark={dark} toggle={toggleTheme}/>
      </div>
      <div className="login-body" ref={loginRef}>
        <div className="login-brand"><CompanyLogo/><span>Transystem Logistics<br/>International Pvt. Ltd.</span></div>
        {error && <div ref={accessErrorRef} role="alert" className="error">{error} {!session&&<button className="link" onClick={()=>fail("")}>Retry</button>}</div>}
        {!session ? !error && <p className="access-progress" role="status"><LoaderCircle size={19}/>Checking access…</p> :
          (hosted || session.localLogin) ? <LocalLogin setup={session.setup} onLogin={accept} onAttempt={()=>fail("")}/> :
          <Login key={String(session.setup)} ready={session.smsReady !== false} onLogin={accept}/>}
      </div>
      <small className="login-footer"><ShieldCheck size={16}/>Authorized access only</small>
    </section>
    {help&&<Dialog size="compact" title="Sign-in help" close={()=>showHelp(false)}>
      {!session?<p>Check your connection, then retry. Contact your administrator if the sign-in service remains unavailable.</p>:
        (hosted||session.localLogin)?<p>Use your assigned username or work email. If you forgot your password or need an account, contact your administrator.</p>:
        <p>Use the mobile number registered by your administrator. If your code hasn’t arrived, check the number and request a new code when the timer ends.</p>}
      <p>Keep your credentials private. On a shared device, sign out from My account before you leave.</p>
      <button className="primary" onClick={()=>showHelp(false)}>Back to sign in</button>
    </Dialog>}
  </div>;
}

function LocalLogin({setup,onLogin,onAttempt}:{setup:boolean;onLogin:(s:Session)=>void;onAttempt:()=>void}) {
  const [visible,reveal]=useState(false);
  const [caps,setCaps]=useState(false);
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  const errorRef=useMotionRef<HTMLParagraphElement>(error,"notice",!!error);
  useEffect(()=>{const hide=()=>{if(document.hidden)reveal(false);};document.addEventListener("visibilitychange",hide);return ()=>document.removeEventListener("visibilitychange",hide);},[]);
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (setup || busy) return;
    const form=e.currentTarget;
    const values=new FormData(form);
    onAttempt();wait(true); fail(""); reveal(false);
    try {
      const next=await api<Session>("session",{action:"password",username:values.get("username"),password:values.get("password")});
      if(!next.user){const password=form.querySelector<HTMLInputElement>("#work-password");if(password){password.value="";password.focus();}}
      onLogin(next);
    }
    catch(err) {
      const password=form.querySelector<HTMLInputElement>("#work-password");
      if (password) { password.value=""; password.focus(); }
      fail(message(err));
    }
    finally { wait(false); }
  }
  return <div className="stack">
    <div><h2>Welcome back</h2><p>Sign in with your work account to continue.</p></div>
    <form method="post" onSubmit={submit} aria-busy={busy}>
      <label>Username<span className="login-field"><UserRound size={17}/>
        <input name="username" spellCheck={false} enterKeyHint="next" autoComplete="username" autoCapitalize="none" required maxLength={254} placeholder="Username or work email"/>
      </span></label>
      <div className="access-password"><label htmlFor="work-password">Password</label><span className="login-field"><LockKeyhole size={17}/>
        <input id="work-password" name="password" enterKeyHint="go"
          onKeyDown={e=>setCaps(e.getModifierState("CapsLock"))} onKeyUp={e=>setCaps(e.getModifierState("CapsLock"))}
          onBlur={()=>setCaps(false)} aria-describedby={caps?"caps-warning":undefined} type={visible?"text":"password"} required autoComplete="current-password" maxLength={256} placeholder="Enter your password" />
        <button type="button" className="icon" disabled={busy} onClick={()=>reveal(!visible)} aria-label={visible?"Hide password":"Show password"} aria-pressed={visible}>
          {visible?<EyeOff size={17}/>:<Eye size={17}/>}
        </button>
      </span>
        {caps&&<small id="caps-warning" role="status">Caps Lock is on</small>}
      </div>
      {setup && <p className="sms-note">Sign-in setup is incomplete. Contact your administrator.</p>}
      {error && <p ref={errorRef} className="error" role="alert">{error}</p>}
      <button className="primary login-submit" disabled={setup || busy}>{busy?<><LoaderCircle className="access-spinner" size={18}/>Signing in…</>:<>Sign in<ArrowRight size={18}/></>}</button>
    </form>
  </div>;
}

export function PasswordSettings({logout}:{logout:()=>Promise<void>}) {
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    if(form.get("next")!==form.get("repeat")) return fail("The new passwords do not match.");
    wait(true); fail("");
    try {
      await api("workspace",{action:"change-password",previous:form.get("previous"),next:form.get("next")});
      await logout();
    } catch(err) { fail(message(err)); }
    finally { wait(false); }
  }
  return <details className="roles">
    <summary><KeyRound size={17}/>Change password</summary>
    <form method="post" className="stack" onSubmit={submit}>
      <label>Current password<input type="password" name="previous" autoComplete="current-password" required/></label>
      <label>New password<input type="password" name="next" minLength={12} maxLength={256} required autoComplete="new-password" placeholder="At least 12 characters"/></label>
      <label>Confirm new password<input type="password" name="repeat" required autoComplete="new-password"/></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="primary" disabled={busy}>Save and sign out</button>
    </form>
  </details>;
}

function Login({ ready, onLogin }: {ready:boolean; onLogin:(s:Session)=>void}) {
  const [phone,setPhone] = useState("");
  const [code,setCode] = useState("");
  const [sent,setSent] = useState(false);
  const [seconds,tick] = useState(0);
  const [busy,wait] = useState(false);
  const [error,fail] = useState("");
  const stepRef=useMotionRef<HTMLDivElement>(sent,"heading");
  const errorRef=useMotionRef<HTMLParagraphElement>(error,"notice",!!error);
  useEffect(()=>{
    if (!seconds) return;
    const timer = setTimeout(()=>tick(seconds-1),1000);
    return ()=>clearTimeout(timer);
  },[seconds]);
  const mobile = normalizePhone(phone);
  async function submit(e?:FormEvent) {
    e?.preventDefault();
    if (busy || !ready || (!e && seconds>0)) return;
    if (!/^\+[1-9]\d{7,14}$/.test(mobile)) return fail("Enter a 10-digit Indian number or include your country code.");
    wait(true); fail("");
    try {
      if (sent && e) {
        onLogin(await api<Session>("session",{action:"verify",phone:mobile,code}));
      } else {
        await api("session",{action:"request",phone:mobile});
        setSent(true); setCode(""); tick(60);
      }
    } catch (err) { if (sent) setCode(""); fail(message(err)); }
    finally { wait(false); }
  }
  return <div className="stack">
    <div ref={stepRef}>
      <h2>{sent ? "Enter your OTP" : "Welcome back"}</h2>
      {!sent&&<p>Sign in with a one-time password sent to your registered mobile number.</p>}
      {sent&&<p>Check the number ending in {mobile.slice(-4)} for your six-digit code.</p>}
    </div>
    <form method="post" onSubmit={submit}>
      {!sent ? <label>Mobile number<span className="login-field"><Smartphone size={17}/>
        <input type="tel" required autoComplete="tel" value={phone} maxLength={22} placeholder="+91  00000 00000"
          onChange={e=>setPhone(e.target.value)}/></span></label> :
        <label>One-time password<span className="login-field"><KeyRound size={17}/>
          <input autoFocus inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6}
            placeholder="6-digit OTP" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,""))}/></span></label>}
      {error && <p ref={errorRef} role="alert" className="error">{error}</p>}
      {!ready && <p className="sms-note">SMS sign-in is unavailable. Contact your administrator.</p>}
      <button className="primary login-submit" disabled={!ready || busy}>{busy ? <><LoaderCircle className="access-spinner" size={17}/>Please wait…</> : sent ? "Verify and sign in" : "Send OTP"}<ArrowRight size={17}/></button>
    </form>
    {sent && <div className="between">
      <button className="link" disabled={busy} onClick={()=>{setSent(false);setCode("");fail("");}}>Change number</button>
      <button className="link" disabled={busy || seconds>0} onClick={()=>void submit()}>{seconds ? "Resend in "+seconds+"s" : "Resend OTP"}</button>
    </div>}
  </div>;
}

const directory = () => api<{accounts:Account[]}>("workspace",{action:"accounts"});
const descriptions = {
  Admin:"Manage CNS requirements, corrections, masters, users and import permissions.",
  Management:"View and export CNS reports.",
  Operations:"Access depends on assigned feature permissions.",
  Billing:"Record CNS details and import ERP and completed CNS reports.",
  Accounting:"Review CNS and billing status and import ERP reconciliation reports.",
};

export function Accounts({user}:{user:User}) {
  const local=!!user.username;
  const availableRoles=hosted||local ? roles.filter(r=>r==="Admin"||r==="Operations") : roles;
  const [accounts,setAccounts] = useState<Account[]>();
  const [editing,edit] = useState<Account>();
  const [role,choose] = useState<Account["role"] | "">("Operations");
  const [error,fail] = useState("");
  const [notice,notify] = useState("");
  const [busy,wait] = useState(false);
  const [revision,revise]=useState(0);
  useEffect(()=>{directory().then(d=>setAccounts(d.accounts)).catch(e=>fail(message(e)));},[]);
  function select(account?:Account) {
    edit(account);
    choose(!account ? "Operations" : availableRoles.some(r=>r===account.role) ? account.role : "");
    fail("");
    notify("");
  }
  async function save(body:Record<string,unknown>) {
    wait(true); fail(""); notify("");
    try {
      await api("workspace",body);
      setAccounts((await directory()).accounts);
      revise(n=>n+1);
      select(); notify(body.action==="reset-users" ? "User reset complete. Only your administrator account remains." : body.action==="disable" ? "Account disabled." : "Role saved.");
    } catch (e) {fail(message(e));} finally {wait(false);}
  }
  return <details className="roles">
    <summary><UserPlus size={17}/>User Management</summary>
    <div className="stack">
      {<form method="post" key={editing?.email ?? accounts?.length} onSubmit={e=>{
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        if(hosted&&(!editing||editing.role!==role)&&role==="Admin"&&!window.confirm("Grant administrator access to "+String(form.get("email"))+"? Administrators can manage accounts and email settings."))return;
        void save({action:editing ? "assign" : "add",email:form.get("email"),role,...(hosted ? (!editing?{password:form.get("password")}: {}) : local ? {password:form.get("password") || undefined,username:form.get("username") || undefined} : {phone:normalizePhone(String(form.get("phone")))})});
      }}>
        <label>Work email<input type="email" required name="email" readOnly={!!editing} defaultValue={editing?.email} maxLength={254} autoComplete="off"/></label>
        {hosted ? (!editing&&<label>Initial password<input type="password" name="password" autoComplete="new-password" required minLength={12} maxLength={256} placeholder="At least 12 characters"/></label>) : local ? <><label>Username<input name="username" required={!editing?.username} readOnly={!!editing?.username} defaultValue={editing?.username ?? ""} minLength={3} maxLength={254} pattern="[a-zA-Z0-9][a-zA-Z0-9._@\\-]*" autoComplete="off" placeholder="e.g. billing01"/></label><label>{editing?.username ? "Reset password (optional)" : "Initial password"}
          <input type="password" name="password" autoComplete="new-password" required={!editing?.username} minLength={12} maxLength={256} placeholder="At least 12 characters"/>
        </label></> : <label>Team member mobile<input type="tel" name="phone" placeholder="+91  00000 00000" maxLength={22}
          required readOnly={hosted} defaultValue={editing?.phone ?? ""}/></label>}
        <label>Role<select required value={role} onChange={e=>choose(e.target.value as Account["role"])}>
          {!role && <option disabled value="">Select a supported role</option>}
          {availableRoles.map(r=><option key={r}>{r}</option>)}</select></label>
        <p>{role ? descriptions[role] : "The current role is unavailable for password accounts. Select a role before saving."}</p>
        <div className="flex">
          <button className="primary" disabled={busy || !accounts || !role}>{editing?.state==="Disabled" ? "Enable and save" : editing ? "Save changes" : "Create user"}</button>
          {editing && <button type="button" className="link" onClick={()=>select()}>Cancel</button>}
        </div>
      </form>}
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {local && !hosted && accounts && accounts.some(a=>a.email!==user.email) && <button type="button" className="outline" disabled={busy} onClick={()=>{
        if(window.prompt("Permanently remove every other account and its login access? CNS data and audit history remain. Type RESET USERS to confirm.")==="RESET USERS") void save({action:"reset-users",confirm:"RESET USERS"});
      }}>Reset all other users</button>}
      {accounts?.map(a=><div key={a.email} className="between role-row">
        <div><b>{a.username || a.email}</b><small>{a.role} · {a.state}</small>{a.username && <small>{a.email}</small>}</div>
        {a.email===user.email ? <small>You</small> : <div className="flex">
          <button className="link" disabled={busy} onClick={()=>select(a)}>Edit</button>
          {a.state!=="Disabled" && <button className="link" disabled={busy} onClick={()=>{
            if(window.confirm("Disable access for "+a.email+"?")) void save({action:"disable",email:a.email});
          }}>Disable</button>}
        </div>}
      </div>)}
      <FeatureAccess key={revision}/>
    </div>
  </details>;
}

