import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, LoaderCircle, Eye, EyeOff, UserRound, KeyRound, Smartphone, ShieldCheck, UserPlus } from "lucide-react";
import {CompanyLogo} from "./company-logo";
import Image from "next/image";
import carrier from "./carrier.png";
import { normalizePhone, roles, type Account, type Session, type User } from "../lib/permissions";
import { api, hosted, message } from "./ui";

export function Access({ children }: { children: (user: User, logout: () => Promise<void>) => ReactNode }) {
  const [session, setSession] = useState<Session>();
  const [error, fail] = useState("");
  const [retry, reload] = useState(0);
  const user = session?.user;
  useEffect(() => {
    let active = true;
    const expire = () => {
      if (!active) return;
      setSession(previous=>({...previous,user:null,setup:false}));
      fail("Your session ended. Sign in to continue.");
    };
    const sync = async () => {
      try {
        const next = await api<Session>("session");
        if (active && (!user || user.expires !== next.user?.expires || user.email !== next.user.email || user.role !== next.user.role)) {
          if (user && !next.user) expire();
          else { setSession(next); fail(""); }
        }
      } catch (err) {
        if (active) { setSession(previous=>({...previous,user:null,setup:false})); fail(message(err)); }
      }
    };
    if (!user) void sync();
    const timeout = user && window.setTimeout(expire, Math.max(0,user.expires - Date.now()));
    const poll = user && window.setInterval(sync,60000);
    window.addEventListener("focus",sync);
    window.addEventListener("tli-expired",expire);
    return () => {
      active = false;
      if (timeout) clearTimeout(timeout);
      if (poll) clearInterval(poll);
      window.removeEventListener("focus",sync);
      window.removeEventListener("tli-expired",expire);
    };
  }, [user,retry]);
  async function logout() {
    const next = await api<Session>("session",{action:"logout"});
    setSession(next); fail("");
  }
  if (user) return children(user,logout);
  return <div className="shell entrance">
    <section className="welcome" aria-label="TLI MSIL Digital">
      <Image className="carrier-scene" src={carrier} alt="Car carrier with the Transystem logo on the cab and Maruti Suzuki on the trailer" unoptimized loading="eager" fetchPriority="high"/>
      <div className="welcome-copy">
        <span>Operations portal</span>
        <h1>TLI MSIL <em>Digital</em></h1>
      </div>
      <div className="road-mark" aria-hidden="true"><i/><i/><i/></div>
    </section>
    <section className="login" aria-label="Account access">
      <div className="login-brand"><CompanyLogo/><span>Transystem Logistics<br/>International Pvt. Ltd.</span></div>
      <div className="login-body">
      {!session ? <p className="access-progress" role="status"><LoaderCircle size={19}/>Checking access…</p> :
        session.localLogin ? <LocalLogin setup={session.setup} onLogin={next=>{setSession(next);fail("");}}/> :
        <Login key={String(session.setup)} ready={session.smsReady !== false} onLogin={next => {setSession(next); fail("");}}/>}
      {error && <div role="alert" className="error">{error} <button className="link" onClick={() => reload(retry+1)}>Retry</button></div>}
      </div>
      <small className="login-footer"><ShieldCheck size={16}/>Authorized access only<span>Transport code <b>T335</b></span></small>
    </section>
  </div>;
}

function LocalLogin({setup,onLogin}:{setup:boolean;onLogin:(s:Session)=>void}) {
  const [visible,reveal]=useState(false);
  const [caps,setCaps]=useState(false);
  const [busy,wait]=useState(false);
  const [error,fail]=useState("");
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values=Object.fromEntries(new FormData(e.currentTarget));
    wait(true); fail("");
    try { onLogin(await api<Session>("session",{action:"password",...values})); }
    catch(err) { fail(message(err)); }
    finally { wait(false); }
  }
  return <div className="stack">
    <div><h2>Sign in</h2><p>Use your work account to continue.</p></div>
    <form onSubmit={submit} aria-busy={busy}>
      <label>Username<span className="login-field"><UserRound size={17}/>
        <input name="username" spellCheck={false} enterKeyHint="next" autoComplete="username" autoCapitalize="none" required maxLength={254} placeholder="Username or work email"/>
      </span></label>
      <div className="access-password"><label htmlFor="work-password">Password</label><span className="login-field"><KeyRound size={17}/>
        <input id="work-password" name="password" enterKeyHint="go"
          onKeyDown={e=>setCaps(e.getModifierState("CapsLock"))} onKeyUp={e=>setCaps(e.getModifierState("CapsLock"))}
          onBlur={()=>setCaps(false)} aria-describedby={caps?"caps-warning":undefined} type={visible?"text":"password"} required autoComplete="current-password" maxLength={256} placeholder="Enter your password" />
        <button type="button" className="icon" onClick={()=>reveal(!visible)} aria-label={visible?"Hide password":"Show password"}>
          {visible?<EyeOff size={17}/>:<Eye size={17}/>}
        </button>
      </span>
        {caps&&<small id="caps-warning" role="status">Caps Lock is on</small>}
      </div>
      {setup && <p className="sms-note">Sign-in setup is incomplete. Contact your administrator.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={setup || busy}>{busy?<><LoaderCircle className="access-spinner" size={18}/>Signing in…</>:<>Sign in<ArrowRight size={18}/></>}</button>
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
    <form className="stack" onSubmit={submit}>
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
  useEffect(()=>{
    if (!seconds) return;
    const timer = setTimeout(()=>tick(seconds-1),1000);
    return ()=>clearTimeout(timer);
  },[seconds]);
  const mobile = normalizePhone(phone);
  async function submit(e?:FormEvent) {
    e?.preventDefault();
    if (!/^\+[1-9]\d{7,14}$/.test(mobile)) return fail("Enter a 10-digit Indian number or include your country code.");
    wait(true); fail("");
    try {
      if (sent && e) {
        onLogin(await api<Session>("session",{action:"verify",phone:mobile,code}));
      } else {
        await api("session",{action:"request",phone:mobile});
        setSent(true); setCode(""); tick(60);
      }
    } catch (err) { fail(message(err)); }
    finally { wait(false); }
  }
  return <div className="stack">
    <div>
      <h2>{sent ? "Enter your OTP" : "Sign in"}</h2>
      {!sent&&<p>We’ll send a one-time password to your registered mobile number.</p>}
      {sent&&<p>Check the number ending in {mobile.slice(-4)} for your six-digit code.</p>}
    </div>
    <form onSubmit={submit}>
      {!sent ? <label>Mobile number<span className="login-field"><Smartphone size={17}/>
        <input type="tel" required autoComplete="tel" value={phone} maxLength={22} placeholder="+91  00000 00000"
          onChange={e=>setPhone(e.target.value)}/></span></label> :
        <label>One-time password<span className="login-field"><KeyRound size={17}/>
          <input autoFocus inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6}
            placeholder="6-digit OTP" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,""))}/></span></label>}
      {error && <p role="alert" className="error">{error}</p>}
      {!ready && <p className="sms-note">SMS sign-in is unavailable. Contact your administrator.</p>}
      <button className="primary" disabled={!ready || busy}>{busy ? "Please wait…" : sent ? "Verify and sign in" : "Send OTP"}<ArrowRight size={17}/></button>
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
  Operations:"Record CNS details. Import permissions are assigned in Masters & Settings.",
  Billing:"Record CNS details and import ERP and completed CNS reports.",
  Accounting:"Review CNS and billing status and import ERP reconciliation reports.",
};

export function Accounts({user}:{user:User}) {
  const local=!!user.username;
  const availableRoles=local ? roles.filter(r=>r==="Admin"||r==="Operations") : roles;
  const [accounts,setAccounts] = useState<Account[]>();
  const [editing,edit] = useState<Account>();
 const [role,choose] = useState<Account["role"]>("Operations");
  const [error,fail] = useState("");
  const [notice,notify] = useState("");
  const [busy,wait] = useState(false);
  useEffect(()=>{directory().then(d=>setAccounts(d.accounts)).catch(e=>fail(message(e)));},[]);
  function select(account?:Account) {
  edit(account);
  choose(
    account?.role === "Admin" &&
    availableRoles.includes("Admin")
      ? "Admin"
      : "Operations"
  );
  fail("");
  notify("");
}
  async function save(body:Record<string,unknown>) {
    wait(true); fail(""); notify("");
    try {
      await api("workspace",body);
      setAccounts((await directory()).accounts);
      select(); notify(body.action==="reset-users" ? "User reset complete. Only your administrator account remains." : body.action==="disable" ? "Account disabled." : "Role saved.");
    } catch (e) {fail(message(e));} finally {wait(false);}
  }
  return <details className="roles">
    <summary><UserPlus size={17}/>User Management</summary>
    <div className="stack">
      {(!hosted || editing) && <form key={editing?.email ?? accounts?.length} onSubmit={e=>{
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        void save({action:editing ? "assign" : "add",email:form.get("email"),role,...(local ? {password:form.get("password") || undefined,username:form.get("username") || undefined} : {phone:normalizePhone(String(form.get("phone")))})});
      }}>
        <label>{hosted ? "Account" : "Work email"}<input type={hosted ? "text" : "email"} required name="email" readOnly={!!editing} defaultValue={editing?.email}/></label>
        {local ? <><label>Username<input name="username" required={!editing?.username} readOnly={!!editing?.username} defaultValue={editing?.username ?? ""} minLength={3} maxLength={254} pattern="[a-zA-Z0-9][a-zA-Z0-9._@\\-]*" autoComplete="off" placeholder="e.g. billing01"/></label><label>{editing?.username ? "Reset password (optional)" : "Initial password"}
          <input type="password" name="password" autoComplete="new-password" required={!editing?.username} minLength={12} maxLength={256} placeholder="At least 12 characters"/>
        </label></> : <label>Team member mobile<input type="tel" name="phone" placeholder="+91  00000 00000" maxLength={22}
          required readOnly={hosted} defaultValue={editing?.phone ?? ""}/></label>}
        <label>Role<select value={role} onChange={e=>choose(e.target.value as Account["role"])}>
          {availableRoles.map(r=><option key={r}>{r}</option>)}</select></label>
        <p>{descriptions[role]}</p>
        <div className="flex">
          <button className="primary" disabled={busy || !accounts}>{editing?.state==="Disabled" ? "Enable and save" : editing ? "Save changes" : "Create user"}</button>
          {editing && <button type="button" className="link" onClick={()=>select()}>Cancel</button>}
        </div>
      </form>}
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {local && accounts && accounts.some(a=>a.email!==user.email) && <button type="button" className="outline" disabled={busy} onClick={()=>{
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
    </div>
  </details>;
}
