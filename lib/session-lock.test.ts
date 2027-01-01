import {expect,it} from "vitest";
import {createSessionLock} from "./session-lock";
it("retains an explicit local sign-out across reloads until a successful login clears it",()=>{
  const entries=new Map<string,string>();
  const storage=()=>({getItem:(k:string)=>entries.get(k)??null,setItem:(k:string,v:string)=>{entries.set(k,v);},removeItem:(k:string)=>{entries.delete(k);}});
  const session=createSessionLock(storage);
  expect(session.isLocked()).toBe(false);
  session.set(true);
  expect(session.isLocked()).toBe(true);
  const reloaded=createSessionLock(storage);
  expect(reloaded.isLocked()).toBe(true);
  reloaded.set(false);
  expect(reloaded.isLocked()).toBe(false);
  expect(entries.size).toBe(0);
});
it("fails closed in memory when browser storage is unavailable",()=>{
  const session=createSessionLock(()=>{throw new Error("Unavailable");});
  session.set(true);
  expect(session.isLocked()).toBe(true);
  session.set(false);
  expect(session.isLocked()).toBe(false);
});
