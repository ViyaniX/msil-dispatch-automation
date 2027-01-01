import { DatabaseSync } from "node:sqlite";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { access, provisionLocal, smsAccess, sessionSeconds, type Command } from "./access";
import { roles, type Role } from "./permissions";

let root: string;
const now = Date.now();
const email = "admin@example.test";
const phone = "+15555550100";
const code = "012345";
const provider = {send:async()=>randomUUID(),verify:async (_:string,value:string)=>value===code};
const sms = (cmd:"request"|"verify", input:unknown, offset=0) =>
  smsAccess(cmd,input,"next",{root,now:now+offset,provider,admin:{email,phone}});
const call = (cmd:Command,token="",input:unknown={},offset=0) => access(cmd,token,input,"next",root,now+offset);
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_AUTH_MODE","local");
  vi.stubEnv("TLI_LOCAL_LOGIN","sms");
  root = mkdtempSync(join(tmpdir(),"msil-test-"));
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(root,{recursive:true,force:true}); });

async function signIn(phone:string,offset=0) {
  const request=await sms("request",{phone},offset);
  expect(request.body).toEqual({requested:true});
  const session=await sms("verify",{phone,code},offset);
  expect(session.status).toBe(200);
  return session.token!;
}
const bootstrap=()=>signIn(phone);
it("disables both local launchers in hosted mode before accessing storage or SMS",async()=>{
  vi.stubEnv("NEXT_PUBLIC_AUTH_MODE","supabase");
  const send=vi.fn(provider.send);
  for(const pilot of ["next","python"]){
    expect(access("session","",{},pilot,root).status).toBe(403);
    const result=await smsAccess("request",{phone},pilot,{root,provider:{...provider,send},admin:{email,phone}});
    expect(result.status).toBe(403);
  }
  expect(send).not.toHaveBeenCalled();
});
it("rejects the removed archive operation even for an administrator",async()=>{
  const token=await bootstrap();
  const result=call("workspace",token,{action:"cns",op:"archive",version:0});
  expect(result.status).toBe(400);
  expect(result.body).not.toHaveProperty("rows");
});
const readCns=(token:string,offset=0)=>call("workspace",token,{action:"cns",op:"read"},offset);

async function invite(admin:string,role:Role) {
  const email = role.split(" ")[0]+"@example.test";
  const phone = "+1555555011"+roles.indexOf(role);
  expect(call("workspace",admin,{action:"add",email,role,phone}).status).toBe(200);
  return signIn(phone);
}
describe("Local SMS access", () => {
  it("only binds the configured legacy admin and preserves other roles for review",async()=>{
    call("session");
    const db=new DatabaseSync(join(root,"accounts.sqlite"));
    try {
      db.exec("insert into accounts(email,role) values('admin@example.test','Admin'),('other@example.test','Billing')");
    } finally { db.close(); }
    const wrong=await smsAccess("request",{phone},"next",{root,now,provider,admin:{phone,email:"other@example.test"}});
    expect(wrong.status).toBe(503);
    const token=await bootstrap();
    const directory=call("workspace",token,{action:"accounts"});
    expect(directory.body.accounts).toContainEqual({email:"other@example.test",role:"Billing",phone:null,state:"Needs mobile"});
    const other={email:"other@example.test",role:"Billing",phone:"+15555550102"};
    expect(call("workspace",token,{action:"assign",...other}).status).toBe(200);
    expect(readCns(await signIn(other.phone)).status).toBe(200);
  });
  it("denies anonymous access and self-selected roles and hides unregistered accounts", async () => {
    for (const action of ["workspace"] as const) expect(call(action).status).toBe(401);
    expect((await sms("request",{phone,role:"Admin"})).status).toBe(400);
    const unknown = "+15555550199";
    expect((await sms("request",{phone:unknown})).body).toEqual({requested:true});
    expect((await sms("verify",{phone:unknown,code})).status).toBe(401);
    expect((await sms("verify",{phone,code})).status).toBe(401);
  });
  it("limits sends and guesses, expires and atomically consumes challenges", async () => {
    await sms("request",{phone});
    expect((await sms("request",{phone})).status).toBe(429);
    for(let i=0;i<5;i++) expect((await sms("verify",{phone,code:"000000"})).status).toBe(401);
    expect((await sms("verify",{phone,code})).status).toBe(401);
    await sms("request",{phone},60000);
    expect((await sms("verify",{phone,code},360000)).status).toBe(401);
    await sms("request",{phone},370000);
    const attempts=await Promise.all([1,2].map(()=>sms("verify",{phone,code},370000)));
    expect(attempts.map(a=>a.status).sort()).toEqual([200,401]);
  });
  it("handles logout, replay, expiry and separate pilot sessions", async () => {
    const token = await bootstrap();
    expect(readCns(token).status).toBe(200);
    expect(access("workspace",token,{action:"cns",op:"read"},"python",root).status).toBe(401);
    expect(call("logout",token).status).toBe(200);
    expect(readCns(token).status).toBe(401);
    expect((await sms("verify",{phone,code})).status).toBe(401);
    const second = await signIn(phone,60000);
    expect(readCns(second,60000+sessionSeconds*1000).status).toBe(401);
  });
  it("rotates only the browser's previous SMS session after successful verification",async()=>{
    const anotherBrowser=await bootstrap();
    const previousToken=await signIn(phone,60000);
    const options={root,now:now+120000,provider,previousToken};
    await sms("request",{phone},120000);
    expect((await smsAccess("verify",{phone,code:"000000"},"next",options)).status).toBe(401);
    expect(readCns(previousToken,120000).status).toBe(200);
    const next=await smsAccess("verify",{phone,code},"next",options);
    expect(next.status).toBe(200);
    expect(next.token).not.toBe(previousToken);
    expect(readCns(previousToken,120000).status).toBe(401);
    expect(readCns(anotherBrowser,120000).status).toBe(200);
    expect(readCns(next.token!,120000).status).toBe(200);
  });
  it("keeps historical lookup unavailable to Accounting",async()=>{
    const admin=await bootstrap();
    const reader=await invite(admin,"Accounting");
    expect(readCns(reader).status).toBe(200);
    expect(call("workspace",reader,{action:"cns",op:"links",origin:"BID",trip:"001"}).status).toBe(403);
  });
  it("revokes sessions on role changes and protects the admin identity", async () => {
    const admin=await bootstrap();
    const token=await invite(admin,"Operations");
    const update={action:"assign",email:"operations@example.test",role:"Management",phone:"+15555550111"};
    expect(call("workspace",admin,{...update,email}).status).toBe(400);
    expect(call("workspace",admin,{...update,phone}).status).toBe(409);
    expect(call("workspace",admin,update).status).toBe(200);
    expect(readCns(token).status).toBe(401);
    const next=await signIn(update.phone,61000);
    expect(call("workspace",next,{action:"cns",op:"grant"}).status).toBe(403);
  });
  it("limits Billing to CNS fields and revokes active access", async () => {
    const admin = await bootstrap(), billing = await invite(admin,"Billing");
    expect(readCns(billing).status).toBe(200);
    expect(call("workspace",billing,{action:"cns",op:"team"}).status).toBe(403);
    expect(call("workspace",billing,{action:"assign",role:"Admin",email}).status).toBe(403);
    expect(call("workspace",admin,{action:"disable",email:"billing@example.test"}).status).toBe(200);
    expect(readCns(billing).status).toBe(401);
  });
  it("keeps retired tracker records in storage and rejects writes from old clients",async()=>{
    const admin=await bootstrap();
    const key='ops:["fleet","TEST01"]';
    const operations={kind:"opsFleet",vehicle:"TEST01",home:"BID",status:"Available",capacity:null,note:""};
    const db=new DatabaseSync(join(root,"accounts.sqlite"));
    try{
      db.prepare("insert into cns_batches values(1,?,?,?)").run(email,new Date(now).toISOString(),"{}");
      db.prepare("insert into cns_changes values(1,'dispatch',?,null,?)").run(key,JSON.stringify(operations));
      const state=readCns(admin).body.state as {version:number;work:unknown};
      expect(state.version).toBe(1);
      expect(state.work).toEqual({});
      expect(call("workspace",admin,{action:"cns",op:"history",key}).body.events).toEqual([]);
      expect(call("workspace",admin,{action:"cns",op:"operationsSave",version:1,operations:{...operations,status:"On trip"}}).status).toBe(400);
      expect(db.prepare("select version,after_value from cns_changes").all()).toEqual([{version:1,after_value:JSON.stringify(operations)}]);
    }finally{db.close();}
  });
  it("limits CNS import permissions to administrators and blocks retired workflows",async()=>{
    const admin=await bootstrap(), ops=await invite(admin,"Operations"), reader=await invite(admin,"Management");
    const member="operations@example.test";
    const grant={action:"cns",op:"grant",rights:{create:true,update:false},member};
    expect(call("workspace",reader,grant).status).toBe(403);
    expect(call("workspace",ops,grant).status).toBe(403);
    expect(call("workspace",admin,grant).body.operators).toMatchObject([{member,create:true,update:false}]);
    expect(readCns(ops).body.rights).toMatchObject(grant.rights);
    expect(call("workspace",admin,{action:"disable",email:member}).status).toBe(200);
    expect(readCns(ops).status).toBe(401);
    expect(call("workspace",admin,{action:"add",email:"old@example.test",phone:"+15555550233",role:"Driver Training"}).status).toBe(400);
    for(const action of ["msil","save-score","productivity","append","entries","scorecard"]){
      expect(call("workspace",admin,{action}).status).not.toBe(200);
    }
  });
});

it("applies the five-failure lock to a normalized username and releases it after 15 minutes",()=>{
  vi.stubEnv("TLI_LOCAL_LOGIN","password");
  provisionLocal(root);
  const first=readFileSync(join(root,"local-logins.txt"),"utf8").match(/Password: (\S+)/)![1];
  for (const username of ["admin","ADMIN","Admin"," admin ","Admin "]) {
    expect(call("password","",{username,password:"incorrect"}).status).toBe(401);
  }
  const input={username:"admin",password:first};
  const blocked=call("password","",input,15*60000-1);
  expect(blocked.status).toBe(401);
  expect(blocked.token).toBeUndefined();
  expect(call("password","",input,15*60000).status).toBe(200);
},30000);

it("provisions unique local credentials, enforces roles and revokes old sessions",()=>{
  vi.stubEnv("TLI_LOCAL_LOGIN","password");
  provisionLocal(root);
  expect(()=>provisionLocal(root)).toThrow();
  const [first,other]=Array.from(readFileSync(join(root,"local-logins.txt"),"utf8").matchAll(/Password: (\S+)/g),m=>m[1]);
  expect(first).not.toBe(other);
  const login=(username:string,password:string)=>call("password","",{username,password});
  expect(login("admin",other).status).toBe(401);
  const a=login("admin",first).token!;
  const b=login("user",other).token!;
  expect(readCns(b).status).toBe(200);
  expect(call("workspace",b,{action:"cns",op:"team"}).status).toBe(403);
  expect(call("workspace",b,{action:"accounts"}).status).toBe(403);
  expect(call("workspace",a,{action:"assign",email:"user@local.invalid",role:"Accounting"}).status).toBe(400);
  expect(readCns(b).status).toBe(200);
  expect(call("workspace",a,{action:"assign",email:"user@local.invalid",role:"Operations"}).status).toBe(200);
  expect(readCns(b).status).toBe(401);
  const reader=login("user",other).token!;
  expect(readCns(reader).status).toBe(200);
  const next=randomUUID();
  expect(call("workspace",reader,{action:"change-password",previous:other,next}).status).toBe(200);
  expect(readCns(reader).status).toBe(401);
  expect(login("user",other).status).toBe(401);
  expect(login("user",next).status).toBe(200);
  vi.stubEnv("TLI_LOCAL_LOGIN","sms");
  expect(login("admin",first).status).toBe(403);
  expect(readCns(a).status).toBe(401);
},20000);

it("links one origin and trip without exposing raw history or modifying the legacy files",async()=>{
  const dir=join(root,"access");mkdirSync(dir);
  const before=JSON.stringify({records:["BID","TVPB"].map(cluster=>({id:1,cluster,"Trip No":"001",VIN_Number:"TEST",private:"hidden"}))});
  writeFileSync(join(root,"operations.json"),before);
  const options={root:dir,now,provider,admin:{email,phone}};
  await smsAccess("request",{phone},"next",options);
  const token=(await smsAccess("verify",{phone,code},"next",options)).token!;
  const db=new DatabaseSync(join(dir,"accounts.sqlite"));
  try{
    db.exec("create table msil_reports(id integer,scope text,status text,payload text)");
    db.prepare("insert into msil_reports values(1,'synthetic','Approved',?)").run(JSON.stringify({category:"trips",company:"BANGALORE-E",rows:[{key:"001",values:["VEH"]}]}));
  }finally{db.close();}
  const result=access("workspace",token,{action:"cns",op:"links",origin:"BID",trip:"001"},"next",dir,now);
  expect(result.body.records).toEqual([{id:1,cluster:"BID","Trip No":"001",VIN_Number:"TEST"}]);
  expect(result.body.matches).toMatchObject([{id:1,values:["VEH"]}]);
  expect(readFileSync(join(root,"operations.json"),"utf8")).toBe(before);
});

it("only Admins can assign individual features; revocation blocks the existing session immediately",()=>{
  vi.stubEnv("TLI_LOCAL_LOGIN","password");
  provisionLocal(root);
  const [first,other]=Array.from(readFileSync(join(root,"local-logins.txt"),"utf8").matchAll(/Password: (\S+)/g),m=>m[1]);
  const admin=call("password","",{username:"admin",password:first}).token!;
  const operator=call("password","",{username:"user",password:other}).token!;
  const member="user@local.invalid";
  const grant={action:"cns",op:"featureGrant",member,rights:{create:false,update:false,editCns:false,reconcileErp:false,exportReports:true}};
  const exportFile={action:"cns",op:"export",version:0,file:"synthetic.xlsx"};
  expect(call("workspace",operator,{action:"cns",op:"featureTeam"}).status).toBe(403);
  expect(call("workspace",operator,grant).status).toBe(403);
  expect(call("workspace",operator,exportFile).status).toBe(403);
  expect(call("workspace",admin,{...grant,rights:{...grant.rights,exportReports:"true"}}).status).toBe(400);
  expect(call("workspace",admin,grant).body.operators).toMatchObject([{member,exportReports:true,editCns:false}]);
  expect(call("workspace",operator,exportFile).status).toBe(200);
  expect(call("workspace",admin,{...grant,rights:{...grant.rights,exportReports:false}}).status).toBe(200);
  expect(call("workspace",operator,{...exportFile,version:1}).status).toBe(403);
  expect(call("workspace",operator,{action:"cns",op:"read"}).status).toBe(200);
},20000);
