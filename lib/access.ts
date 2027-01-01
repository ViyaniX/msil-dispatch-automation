import {cnsAction,cnsSchema,accountFeatureSchema,localAccessKey} from "./cns-local.ts";
// Local pilots only. Both launchers use this module and the same account database.
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { roles, type User } from "./permissions.ts";
import { twilio, type Sms } from "./sms.ts";

const email = z.string().trim().toLowerCase().email().max(254);
const mobile = z.string().regex(/^\+[1-9]\d{7,14}$/);
const assignment = z.object({email,phone:mobile,role:z.enum(roles)});
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
export const sessionSeconds = 8 * 3600;
export type Command = "password" | "session" | "logout" | "workspace";
type Result = { status: number; body: Record<string, unknown>; token?: string };
const ok = (body: Result["body"], token?: string): Result => ({ status: 200, body, token });
const error = (status: number, error: string): Result => ({ status, body: { error } });
const forbidden = error(403, "Your account does not have permission for this action.");
const invalid = error(400, "Check the information you entered and try again.");

const defaultRoot = () => join(process.cwd(),"data","access");
function open(root:string) {
  mkdirSync(root, { recursive:true, mode:0o700 });
  const db = new DatabaseSync(join(root,"accounts.sqlite"));
  try {
    db.exec(`
      pragma busy_timeout=5000;
      create table if not exists accounts(
        email text primary key, role text not null, salt text, hash text, disabled integer not null default 0,
        invitation text, until integer
      );
      create table if not exists sessions(
        key text primary key, email text references accounts(email), expires integer not null, pilot text not null
      );
      create table if not exists attempts(email text, at integer);
      create table if not exists events(at integer, actor text, action text, subject text);
      create table if not exists mobiles(
        email text primary key references accounts(email), phone text unique not null
      );
      create table if not exists local_logins(
        email text primary key references accounts(email), username text unique not null,
        salt text not null, digest blob not null
      );
      create table if not exists challenges(
        phone text primary key, nonce text not null, sent integer not null, sid text, tries integer not null default 0
      );
      ${cnsSchema}
      ${accountFeatureSchema}
      begin immediate;
    `);
    return db;
  } catch (err) { db.close(); throw err; }
}

const localMode = () => process.env.TLI_LOCAL_LOGIN==="password" && process.env.NEXT_PUBLIC_AUTH_MODE!=="supabase";
const password = z.string().min(12).max(256).refine(v=>v.trim().length>=12);
const passwordDigest = (value:string,salt:string) => scryptSync(value,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});

function setPassword(db:DatabaseSync,address:string,username:string,value:string) {
  const salt = secret();
  db.prepare(`insert into local_logins(email,username,salt,digest) values(?,?,?,?)
    on conflict(email) do update set salt=excluded.salt,digest=excluded.digest`)
    .run(address,username,salt,passwordDigest(value,salt));
  db.prepare("delete from sessions where email=?").run(address);
}

// Rotate just the session in this browser after successful authentication.
// Keep the invalidation and issuance together in the calling transaction.
function issueSession(db:DatabaseSync, email:string, pilot:string, now:number, previousToken?:string) {
  if (previousToken) {
    db.prepare("delete from sessions where key=? and pilot=?").run(digest(previousToken),pilot);
  }
  const token=secret();
  const expires=now+sessionSeconds*1000;
  db.prepare("insert into sessions values(?,?,?,?)").run(digest(token),email,expires,pilot);
  return {token,expires};
}

// Called only by the operator's setup script, never from an HTTP request.
export function provisionLocal(root=defaultRoot()) {
  if (!localMode()) throw new Error("Set TLI_LOCAL_LOGIN=password in .env.local for the local pilot.");
  transaction(root,db=>{
    if (db.prepare("select 1 from local_logins limit 1").get()) throw new Error("Local logins already exist.");
    const admins = db.prepare("select email from accounts where role='Admin' and disabled=0").all();
    if (admins.length>1 || (!admins.length && db.prepare("select 1 from accounts").get())) {
      throw new Error("Setup requires an empty workspace or exactly one active administrator.");
    }
    const admin = String(admins[0]?.email ?? "admin@local.invalid");
    if (!admins.length) db.prepare("insert into accounts(email,role) values(?,'Admin')").run(admin);
    const member = "user@local.invalid";
    if (db.prepare("select 1 from accounts where email=?").get(member)) throw new Error("Local user already exists.");
    db.prepare("insert into accounts(email,role) values(?,'Operations')").run(member);
    const lines = ["TLI MSIL Digital | Local sign-in","Change each password in My account, then remove this file.",""];
    for(const [address,username] of [[admin,"admin"],[member,"user"]]) {
      const value = randomBytes(15).toString("base64url");
      setPassword(db,address,username,value);
      lines.push("Username: "+username,"Password: "+value,"");
      db.prepare("insert into events values(?,?,?,?)").run(Date.now(),"Local operator","Provisioned login",address);
    }
    writeFileSync(join(root,"local-logins.txt"),lines.join("\n"),{flag:"wx",mode:0o600});
  });
}

export function access(command: Command, token: string, input: unknown = {}, pilot = "next",
  root = defaultRoot(), now = Date.now()): Result {
  if (process.env.NEXT_PUBLIC_AUTH_MODE === "supabase") return forbidden;
  const db = open(root);
  const local = localMode();
  pilot = (local ? "password:" : "sms:") + pilot;
  try {
    const event = (actor: string, action: string, subject: string) =>
      db.prepare("insert into events values (?,?,?,?)").run(now,actor,action,subject);
    const key = digest(token);
    db.prepare("delete from sessions where expires <= ?").run(now);
    const current = db.prepare(`select a.email,a.role,s.expires from sessions s join accounts a using(email)
      where s.key=? and s.pilot=? and a.disabled=0`).get(key,pilot) as User | undefined;
    if(current)current.accessKey=localAccessKey(db,current);
    if (local && current) current.username = db.prepare("select username from local_logins where email=?").get(current.email)?.username as string;
    const setup = local ? !db.prepare("select 1 from local_logins").get() : !db.prepare("select 1 from accounts join mobiles using(email) where role='Admin' and disabled=0").get();
    function run(): Result {
      if (command === "session") {
        if(current&&!roles.includes(current.role))return ok({user:null,setup:false,localLogin:local},"");
        return ok({user:current ?? null,setup,localLogin:local,smsReady:!!twilio()});
      }
      if (command === "logout") {
        db.prepare("delete from sessions where key=? and pilot=?").run(key,pilot);
        return ok({user:null,setup,localLogin:local,smsReady:!!twilio()},"");
      }
      function matchesPassword(username:string,value:string) {
        db.prepare("delete from attempts where at<=?").run(now-900000);
        const id = "password:"+digest(username);
        if (db.prepare("select 1 from attempts where email=? limit 1 offset 4").get(id)) return;
        const row = db.prepare(`select email,role,l.salt,l.digest from local_logins l join accounts using(email)
          where l.username=? and disabled=0`).get(username);
        const actual = passwordDigest(value,String(row?.salt ?? "missing"));
        if (!row || !timingSafeEqual(actual,row.digest as Uint8Array)) {
          db.prepare("insert into attempts values(?,?)").run(id,now);
          return;
        }
        db.prepare("delete from attempts where email=?").run(id);
        return row;
      }
      const denied = error(401,"Check your username and password. After five failed attempts, wait 15 minutes.");
      if (command==="password") {
        if (!local) return forbidden;
        const parsed=z.object({username:z.string().trim().toLowerCase().min(1).max(254),password:z.string().min(1).max(256)}).strict().safeParse(input);
        if (!parsed.success) return invalid;
        const {username,password:value}=parsed.data;
        const account=matchesPassword(username,value);
        if (!account || !roles.includes(account.role as User["role"])) return denied;
        const {token:next,expires}=issueSession(db,String(account.email),pilot,now,token);
        event(String(account.email),"Local sign-in",pilot);
        return ok({user:{email:account.email,role:account.role,username,expires,accessKey:localAccessKey(db,{email:String(account.email),role:account.role as User["role"]})},setup:false,localLogin:true},next);
      }
      if (!current || !roles.includes(current.role)) return error(401,"Your session ended. Sign in again.");
      if (command !== "workspace" || !input || typeof input !== "object") return invalid;
      const body = input as Record<string,unknown>;
      if (body.action==="cns") return cnsAction(db,current,body,now,root,pilot.endsWith(":python"));
      if (local && current.username && body.action==="change-password") {
        const parsed=z.object({previous:z.string().min(1).max(256),next:password}).safeParse(body);
        if (!parsed.success || parsed.data.previous===parsed.data.next) return error(400,"Use a different password with at least 12 characters.");
        if (!matchesPassword(current.username,parsed.data.previous)) return error(400,"Current password incorrect or temporarily locked.");
        setPassword(db,current.email,current.username,parsed.data.next);
        event(current.email,"Changed password",current.email);
        return ok({ok:true},"");
      }
      if (current.role!=="Admin") return forbidden;
      if (body.action === "accounts") {
        if (local) return ok({accounts:db.prepare(`select email,username,role,case when disabled then 'Disabled'
          when username is null then 'Needs password' else 'Active' end state from accounts left join local_logins using(email)
          order by email`).all()});
        const accounts = db.prepare(`select email,role,phone,case when disabled then 'Disabled'
          when phone is null then 'Needs mobile' else 'Active' end state
          from accounts left join mobiles using(email) order by email`).all();
        return ok({accounts});
      }
      if (body.action === "reset-users") {
        if (!local || !current.username || body.confirm !== "RESET USERS") return forbidden;
        const others=db.prepare("select a.email,l.username from accounts a left join local_logins l using(email) where a.email<>?").all(current.email);
        for(const account of others){
          const address=String(account.email);
          db.prepare("delete from msil_grants where email=?").run(address);
          db.prepare("delete from user_feature_access where email=?").run(address);
          db.prepare("delete from sessions where email=?").run(address);
          db.prepare("delete from challenges where phone in (select phone from mobiles where email=?)").run(address);
          db.prepare("delete from attempts where email=? or email=?").run(address,"password:"+digest(String(account.username??"")));
          db.prepare("delete from mobiles where email=?").run(address);
          db.prepare("delete from local_logins where email=?").run(address);
          db.prepare("delete from accounts where email=?").run(address);
          event(current.email,"Removed account during user reset",address);
        }
        return ok({ok:true,removed:others.length});
      }
      const target = email.safeParse(body.email);
      if (!target.success || current.email === target.data) return invalid;
      const address = target.data;
      const revoke = () => {
        if(body.action==="disable" || body.role!=="Operations") db.prepare("delete from msil_grants where email=?").run(address);
        if(body.action==="disable")db.prepare("insert into user_feature_access values(?,0,0,0) on conflict(email) do update set edit_cns=0,reconcile_erp=0,export_reports=0").run(address);
        db.prepare("delete from sessions where email=?").run(address);
        db.prepare("delete from challenges where phone in (select phone from mobiles where email=?)").run(address);
      };
      if (body.action === "disable") {
        if (!db.prepare("update accounts set disabled=1,invitation=null where email=?").run(address).changes) return invalid;
        revoke();
        event(current.email,"Disabled",address);
        return ok({ok:true});
      }
      if (body.action === "assign" || body.action === "add") {
        const exists = !!db.prepare("select 1 from accounts where email=?").get(address);
        if (exists !== (body.action === "assign")) return error(409,"Check the account list. Use Edit for an existing email.");
        if (local) {
          const login=db.prepare("select username from local_logins where email=?").get(address);
          const parsed=z.object({role:z.enum(["Admin","Operations"]),password:password.optional(),username:z.string().trim().toLowerCase().min(3).max(254).regex(/^[a-z0-9][a-z0-9._@-]*$/).optional()}).safeParse(body);
          if (!parsed.success || (!login && !parsed.data.password)) return error(400,"Choose a role and a password of at least 12 characters.");
          const {role,password:value}=parsed.data;
          const username=String(login?.username ?? parsed.data.username ?? address);
          if (db.prepare("select 1 from local_logins where username=? and email<>?").get(username,address)) return error(409,"That username is already assigned.");
          revoke();
          db.prepare(`insert into accounts(email,role) values(?,?) on conflict(email)
            do update set role=excluded.role,disabled=0`).run(address,role);
          if (value) setPassword(db,address,username,value);
          event(current.email,"Assigned "+role,address);
          return ok({ok:true});
        }
        const parsed = assignment.safeParse(input);
        if (!parsed.success) return invalid;
        const {phone,role} = parsed.data;
        if (db.prepare("select 1 from mobiles where phone=? and email<>?").get(phone,address)) {
          return error(409,"That mobile number belongs to another account.");
        }
        revoke();
        db.prepare(`insert into accounts(email,role) values(?,?) on conflict(email)
          do update set disabled=0,role=excluded.role,hash=null,salt=null,invitation=null,until=null`).run(address,role);
        db.prepare("insert into mobiles values(?,?) on conflict(email) do update set phone=excluded.phone").run(address,phone);
        event(current.email,"Assigned " + role,address);
        return ok({ok:true});
      }
      return invalid;
    }
    const result = run();
    db.exec("commit");
    return result;
  } finally {
    db.close();
  }
}

type SmsOptions = {
  root?:string; now?:number; provider?:Sms; admin?:{email:string;phone:string};
  previousToken?:string;
};
const rejected = error(401,"Invalid or expired code. Try again or request another OTP.");
const unavailable = error(503,"SMS delivery is unavailable. Contact your administrator.");
const sent = ok({requested:true});

// Reserve attempts synchronously, release the SQLite lock while contacting the
// provider, then require the same challenge and active account before sign-in.
function transaction<T>(root:string, task:(db:DatabaseSync)=>T):T {
  const db = open(root);
  try {
    const result = task(db);
    db.exec("commit");
    return result;
  } finally { db.close(); }
}

export async function smsAccess(command:"request"|"verify", input:unknown, pilot="next",
  options:SmsOptions={}):Promise<Result> {
  if (process.env.NEXT_PUBLIC_AUTH_MODE === "supabase") return forbidden;
  const parsed = (command==="request" ? z.object({phone:mobile}).strict() :
    z.object({phone:mobile,code:z.string().regex(/^\d{6}$/)}).strict()).safeParse(input);
  if (!parsed.success) return invalid;
  if (localMode()) return forbidden;
  const provider = options.provider ?? twilio();
  if (!provider) return error(503,"SMS is not configured. Ask your administrator to set up SMS delivery.");
  const root = options.root ?? defaultRoot();
  const now = options.now ?? Date.now();
  const {phone} = parsed.data;
  const admin = options.admin ?? {email:process.env.TLI_ADMIN_EMAIL,phone:process.env.TLI_ADMIN_PHONE};
  const identity = (db:DatabaseSync) => db.prepare(`select a.email,a.role from accounts a join mobiles m using(email)
    where m.phone=? and a.disabled=0`).get(phone) as Pick<User,"email"|"role"> | undefined;

  const pending = transaction(root,(db):Result|{nonce:string;sid?:string} => {
    if (!db.prepare("select 1 from mobiles limit 1").get()) {
      // The operator binds the first number privately. Never promote a legacy user.
      const initial = assignment.safeParse({...admin,role:"Admin"});
      const needsSetup = error(503,"The administrator mobile number needs configuration.");
      if (!initial.success) return needsSetup;
      const first = initial.data;
      if (db.prepare("select 1 from accounts limit 1").get()) {
        if (!db.prepare("select 1 from accounts where email=? and role='Admin' and disabled=0").get(first.email)) return needsSetup;
      } else db.prepare("insert into accounts(email,role) values(?,'Admin')").run(first.email);
      db.prepare("insert into mobiles values(?,?)").run(first.email,first.phone);
    }
    db.prepare("delete from attempts where at<=?").run(now-900000);
    db.prepare("delete from challenges where sent<=?").run(now-300000);
    if (command==="request") {
      const rateKey = "sms:"+digest(phone);
      const recent = db.prepare("select count(*) as n,max(at) as last from attempts where email=?").get(rateKey)!;
      if (Number(recent.n)>=5 || (recent.last!==null && now-Number(recent.last)<60000)) {
        return error(429,"Please wait before requesting another code. Limit of five requests in 15 minutes.");
      }
      db.prepare("insert into attempts values(?,?)").run(rateKey,now);
      if (!identity(db)) return sent;
      const nonce = secret();
      db.prepare("insert or replace into challenges(phone,nonce,sent) values(?,?,?)").run(phone,nonce,now);
      return {nonce};
    }
    const challenge = db.prepare("select * from challenges where phone=? and tries<5 and sid is not null").get(phone);
    if (!challenge || !identity(db)) return rejected;
    db.prepare("update challenges set tries=tries+1 where phone=?").run(phone);
    return {nonce:String(challenge.nonce),sid:String(challenge.sid)};
  });
  if ("status" in pending) return pending;
  if (command==="request") {
    let sid:string;
    try { sid = await provider.send(phone); } catch { return unavailable; }
    transaction(root,db=>db.prepare("update challenges set sid=? where phone=? and nonce=?").run(sid,phone,pending.nonce));
    return sent;
  }
  if (!pending.sid || !("code" in parsed.data)) return rejected;
  try { if (!await provider.verify(pending.sid,String(parsed.data.code))) return rejected; }
  catch { return unavailable; }
  return transaction(root,db=>{
    const finished = options.now ?? Date.now();
    const consumed = db.prepare("delete from challenges where phone=? and nonce=? and sent>?")
      .run(phone,pending.nonce,finished-300000);
    const user = identity(db);
    if (!consumed.changes || !user || !roles.includes(user.role)) return rejected;
    const {token,expires}=issueSession(db,user.email,"sms:"+pilot,finished,options.previousToken);
    db.prepare("insert into events values(?,?,?,?)").run(finished,user.email,"SMS sign-in",pilot);
    return ok({user:{...user,expires},setup:false},token);
  });
}
