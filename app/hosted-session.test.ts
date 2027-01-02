import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {sessionMessages} from "../lib/hosted-session";
const mock=vi.hoisted(()=>({
  getSession:vi.fn(),getUser:vi.fn(),signInWithPassword:vi.fn(),signOut:vi.fn(),rpc:vi.fn()
}));
vi.mock("@supabase/supabase-js",()=>({createClient:()=>({auth:mock,rpc:mock.rpc})}));
const identity={id:"operator",email:"operator@example.test",email_confirmed_at:"2027-01-01"};
const authorized={actor:identity.id,role:"Operations",create:false,update:false,features:{editCns:false,reconcileErp:true,exportReports:false}};
let expires:number;
beforeEach(()=>{
  vi.resetModules();vi.resetAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL","https://example.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY","synthetic-public-key");
  vi.stubEnv("NEXT_PUBLIC_TLI_ORG_ID","synthetic");
  const entries=new Map<string,string>();
  vi.stubGlobal("window",{sessionStorage:{getItem:(k:string)=>entries.get(k)??null,setItem:(k:string,v:string)=>entries.set(k,v),removeItem:(k:string)=>entries.delete(k)},dispatchEvent:vi.fn()});
  expires=Math.floor(Date.now()/1000)+3600;
  mock.getSession.mockResolvedValue({data:{session:{user:identity,expires_at:expires}},error:null});
  mock.getUser.mockResolvedValue({data:{user:identity},error:null});
  mock.signOut.mockResolvedValue({error:null});
  mock.signInWithPassword.mockResolvedValue({error:null});
  mock.rpc.mockImplementation(async(name:string)=>name==="cns_rights"?{data:authorized,error:null,status:200}:{data:null,error:{code:"test"}});
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
const request=async()=> (await import("./hosted")).hostedRequest;
it("preserves the current role and independent ERP permissions through sign-in and passive checks",async()=>{
  const api=await request();
  const next=await api("session",{action:"password",username:identity.email,password:"synthetic"});
  expect(next).toMatchObject({user:{email:identity.email,role:"Operations",accessKey:JSON.stringify(["Operations",false,false,false,true,false])}});
  expect(await api("session")).toEqual(next);
  expect(mock.signInWithPassword).toHaveBeenCalledOnce();
  expect(mock.signOut).not.toHaveBeenCalled();
});
it("automatically returns a signed-out form state for an expired session and prevents stale restoration",async()=>{
  mock.getSession.mockResolvedValueOnce({data:{session:{user:identity,expires_at:Math.floor(Date.now()/1000)-1}},error:null});
  const api=await request();
  expect(await api("session")).toMatchObject({user:null,localLogin:true,notice:sessionMessages.expired});
  expect(mock.getUser).not.toHaveBeenCalled();
  expect(await api("session")).toMatchObject({user:null});
  expect(mock.getSession).toHaveBeenCalledOnce();
});
it("recovers one temporary authorization request failure without logging out",async()=>{
  mock.getUser.mockResolvedValueOnce({data:{user:null},error:{status:503,name:"AuthRetryableFetchError"}});
  const api=await request();
  expect(await api("session")).toMatchObject({user:{role:"Operations"}});
  expect(mock.getUser).toHaveBeenCalledTimes(2);
  expect(mock.signOut).not.toHaveBeenCalled();
});
it("fails closed on sustained network errors without falsely reporting no membership, even when logout fails",async()=>{
  mock.getUser.mockResolvedValue({data:{user:null},error:{status:503,name:"AuthRetryableFetchError"}});
  mock.signOut.mockRejectedValue(new Error("Network offline"));
  const api=await request();
  expect(await api("session")).toMatchObject({user:null,localLogin:true,notice:sessionMessages.unavailable});
  expect(mock.getUser).toHaveBeenCalledTimes(2);
  expect(await api("session")).toMatchObject({user:null});
  await expect(api("workspace",{action:"cns",op:"read"})).rejects.toThrow(sessionMessages.expired);
});
it("blocks a genuine inactive membership without retrying or bypassing the server",async()=>{
  mock.rpc.mockResolvedValue({data:null,error:{code:"42501"},status:403});
  const api=await request();
  expect(await api("session")).toMatchObject({user:null,localLogin:true,notice:sessionMessages.denied});
  expect(mock.getUser).toHaveBeenCalledOnce();
  expect(mock.signOut).toHaveBeenCalledOnce();
});
it("distinguishes expired access tokens from a disabled account and supports fresh login",async()=>{
  mock.rpc.mockResolvedValueOnce({data:null,error:{code:"PGRST301"},status:401});
  const api=await request();
  expect(await api("session")).toMatchObject({user:null,notice:sessionMessages.expired});
  expect(await api("session",{action:"password",username:identity.email,password:"synthetic"})).toMatchObject({user:{role:"Operations"}});
});
it("does not retry invalid credentials or report them as a connection failure",async()=>{
  mock.signInWithPassword.mockResolvedValueOnce({error:{status:400,code:"invalid_credentials"}});
  const api=await request();
  await expect(api("session",{action:"password",username:identity.email,password:"wrong"})).rejects.toThrow(sessionMessages.invalid);
  expect(mock.signInWithPassword).toHaveBeenCalledOnce();
  expect(mock.rpc).not.toHaveBeenCalled();
});
