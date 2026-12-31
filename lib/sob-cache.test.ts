import {it,expect} from "vitest";
import type {Snapshot} from "./monthly";
import {mergeSobRead,sobRevision} from "./sob-cache";
const row=(id:string,version:number):Snapshot=>({kind:"sob",id,version,approved:true,cluster:"BID",group:"TEST",from:"2026-04-01",to:"2026-04-30",asOf:"2026-04-15",target:15,actual:20,file:"synthetic.csv",actor:"test",at:""});
it("preserves cached history, fetches by revision and retains identity for unchanged data",()=>{
  const rows=[row("a",2),row("b",4)];
  expect(sobRevision(rows)).toBe(4);
  expect(mergeSobRead(rows,[],true)).toBe(rows);
  expect(mergeSobRead(rows,[row("c",5),row("d",5)],true)).toEqual([...rows,row("c",5),row("d",5)]);
});
it("replaces the cache on a full refresh and rejects invalid or duplicate deltas",()=>{
  const rows=[row("a",2),row("b",4)];
  expect(mergeSobRead(rows,[row("c",1)],false)).toEqual([row("c",1)]);
  expect(()=>mergeSobRead(rows,[row("a",5)],true)).toThrow();
  expect(()=>mergeSobRead(rows,[row("c",4)],true)).toThrow();
  expect(()=>mergeSobRead(undefined,[],true)).toThrow();
  expect(()=>mergeSobRead(rows,[row("c",5),row("c",6)],true)).toThrow();
});
