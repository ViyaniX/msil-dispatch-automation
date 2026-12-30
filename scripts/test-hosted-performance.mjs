import assert from "node:assert/strict";
import {readHostedWorkspace,applyExportAudit} from "../lib/cns-paged-read.ts";
import {workspaceRequest} from "../lib/cns-service.ts";

const organization="10000000-0000-4000-8000-000000000001";
const rights={role:"Admin",actor:"10000000-0000-4000-8000-000000000002",create:true,update:true};
let meta={version:257,rights,logs:[],settings:null,counts:{jobs:9100,rows:15069,work:0}};
let calls=0,max=0,pending=0;
const read=async({section,page_offset=0,expected_version})=>{
  calls++;
  if(section==="meta")return meta;
  assert.equal(expected_version,meta.version);
  pending++;max=Math.max(max,pending);
  await Promise.resolve();pending--;
  const len=Math.min(1000,meta.counts[section]-page_offset);
  return {version:meta.version,data:Object.fromEntries(Array.from({length:len},(_,i)=>[String(page_offset+i),{synthetic:page_offset+i}]))};
};
const first=await readHostedWorkspace(organization,read);
assert.equal(Object.keys(first.state.jobs).length,9100);
assert.equal(Object.keys(first.state.rows).length,15069);
assert.equal(max,3);
const coldCalls=calls;
// Larger authorized read pages retain every row and the same metadata checks.
calls=0;max=0;
const readLarge=async({section,page_offset=0,expected_version})=>{
  calls++;
  if(section==="meta")return meta;
  assert.equal(expected_version,meta.version);
  pending++;max=Math.max(max,pending);
  await Promise.resolve();pending--;
  const len=Math.min(2500,meta.counts[section]-page_offset);
  return {version:meta.version,data:Object.fromEntries(Array.from({length:len},(_,i)=>[String(page_offset+i),{synthetic:page_offset+i}]))};
};
const large=await readHostedWorkspace(organization,readLarge,undefined,3,rights.actor,2500);
assert.deepEqual(large,first);
assert.equal(max,3);
assert.equal(calls,13);
const largeColdCalls=calls;
calls=0;
assert.equal(await readHostedWorkspace(organization,readLarge,large,3,rights.actor,2500),large);
assert.equal(calls,1);
await assert.rejects(readHostedWorkspace(organization,readLarge,undefined,3,rights.actor,3001),/Invalid page size/);
console.log("PASS: "+coldCalls+" → "+largeColdCalls+" cold RPCs with identical complete records.");

calls=0;max=0;
const fast=await readHostedWorkspace(organization,read,undefined,4,rights.actor);
assert.equal(fast.state.version,first.state.version);
assert.equal(max,4);
assert.equal(calls,coldCalls);
calls=0;
await assert.rejects(readHostedWorkspace(organization,read,first,4,"different-user"),/membership changed/);
assert.equal(calls,1);
calls=0;
assert.equal(await readHostedWorkspace(organization,read,first),first);
assert.equal(calls,1);
meta={...meta,version:258};
calls=0;
const next=await readHostedWorkspace(organization,read,first);
assert.equal(next.state.version,258);
assert.equal(calls,coldCalls);
calls=0;
meta={...meta,rights:{...rights,update:false}};
const permissionChange=await readHostedWorkspace(organization,read,next);
assert.equal(permissionChange.rights.update,false);
assert.equal(calls,coldCalls);
await assert.rejects(readHostedWorkspace(organization,async({section})=>section==="meta"?meta:{version:258,data:{}}),/Workspace changed/);

const config={origin:"https://portal.example.test",organization,url:"https://database.example.test",publicKey:"public",secret:"sb_secret_synthetic",paged:true};
const request=(extra={})=>new Request(config.origin+"/api/cns",{method:"POST",headers:{origin:config.origin,authorization:"Bearer synthetic","content-type":"application/json"},body:JSON.stringify({organization,request:{op:"export",action:"cns",version:258,file:"Synthetic.xlsx",reason:"Filtered · 10 requirements",...extra}})});
const rpcCalls=[];
meta={...meta,rights};
let saves=0;
const send=async(url,options)=>{
  const name=String(url).split("/").at(-1);
  const params=JSON.parse(options.body);rpcCalls.push(name);
  if(name==="cns_rights")return Response.json(rights);
  if(name==="cns_read_page"){assert.equal(params.section,"meta");return Response.json(meta);}
  if(name==="cns_save"){assert.equal(params.expected,258);assert.deepEqual(params.changes,[]);assert.equal(params.entry.file,"Synthetic.xlsx");saves++;return new Response(null,{status:204});}
  throw Error("Unexpected full read");
};
const response=await workspaceRequest(request(),config,send);
assert.equal(response.status,200);
const result=await response.json();
assert.equal(result.auditOnly,true);
assert.equal(result.refresh,true);
assert.equal(result.version,259);
assert.deepEqual(rpcCalls,["cns_rights","cns_read_page","cns_save"]);
const patched=applyExportAudit(next,258,result);
assert.equal(patched.state.jobs,next.state.jobs);
assert.equal(patched.state.rows,next.state.rows);
assert.equal(patched.state.logs[0].file,"Synthetic.xlsx");
assert.equal(patched.state.version,259);
assert.equal(applyExportAudit(first,258,result),undefined);
assert.equal(applyExportAudit(permissionChange,258,result),undefined);
assert.equal((await workspaceRequest(request({version:257}),config,send)).status,400);
assert.equal((await workspaceRequest(request({file:""}),config,send)).status,400);
assert.equal(saves,1);
assert.equal((await workspaceRequest(request(),config,async()=>new Response(null,{status:401}))).status,401);
console.log("PASS: "+coldCalls+" cold page/metadata RPC calls → 1 unchanged refresh; export audit uses 3 RPC calls, zero full-data reads or record mutations. Tested version/rights changes, stale/missing pages, audit conflicts and authentication.");
