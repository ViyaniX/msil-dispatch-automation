import {expect,it,vi} from "vitest";
import {workspaceRequest} from "./cns-service";
import {initial} from "./cns-model";
import {onRequest} from "../functions/api/cns";

const organization="10000000-0000-4000-8000-000000000001";
const config={organization,origin:"https://portal.example.org",url:"https://project.example.org",publicKey:"public",secret:"sb_secret_test"};
const rights={role:"Management",actor:"10000000-0000-4000-8000-000000000002",create:false,update:false};
function call(op="read",org=organization,origin=config.origin){
  return new Request(config.origin+"/api/cns",{method:"POST",headers:{origin,authorization:"Bearer user-token","content-type":"application/json"},
    body:JSON.stringify({organization:org,request:{action:"cns",op,version:0,role:"Admin",rights:{role:"Admin"},file:"sample"}})});
}
it("rejects unconfigured Pages, unapproved origins, anonymous and incorrect organizations",async()=>{
  const send=vi.fn(async()=>Response.json(rights));
  expect((await onRequest({request:call(),env:{} as never})).status).toBe(503);
  expect((await workspaceRequest(call("read",organization,"https://other.example.org"),config,send)).status).toBe(403);
  const anonymous=call();
  anonymous.headers.delete("authorization");
  expect((await workspaceRequest(anonymous,config,send)).status).toBe(401);
  expect(send).not.toHaveBeenCalled();
  expect((await workspaceRequest(call("read","wrong"),config,send)).status).toBe(400);
  expect(send).toHaveBeenCalledTimes(1);
  send.mockResolvedValueOnce(new Response(null,{status:403}));
  expect((await workspaceRequest(call(),config,send)).status).toBe(403);
  expect(send).toHaveBeenCalledTimes(2);
});
it("uses authenticated rights before privileged reads and rejects role overrides",async()=>{
  const send=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
    const headers=new Headers(init?.headers);
    if(String(input).endsWith("cns_rights")){
      expect(headers.get("authorization")).toBe("Bearer user-token");
      expect(headers.get("apikey")).toBe("public");
      return Response.json(rights);
    }
    expect(headers.get("apikey")).toBe(config.secret);
    expect(headers.has("authorization")).toBe(false);
    expect(String(input)).toBe(config.url+"/rest/v1/rpc/cns_load");
    return Response.json({...initial(),links:[{private:"hidden"}]});
  });
  const response=await workspaceRequest(call(),config,send);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("access-control-allow-origin")).toBe(config.origin);
  expect(await response.text()).not.toMatch(/hidden|sb_secret|user-token/);
  expect((await workspaceRequest(call("config"),config,send)).status).toBe(403);
  expect((await workspaceRequest(call("review"),config,send)).status).toBe(403);
  expect(send).toHaveBeenCalledTimes(4);
});
it("pins the actor, role, revision and organization for hosted saves",async()=>{
  const send=vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(rights))
    .mockResolvedValueOnce(Response.json({...initial(),links:[]})).mockResolvedValueOnce(new Response(null,{status:204}));
  const result=await workspaceRequest(call("export"),config,send);
  expect(result.status).toBe(200);
  const [url,options]=send.mock.calls[2];
  expect(url).toBe(config.url+"/rest/v1/rpc/cns_save");
  expect(JSON.parse(String(options?.body))).toMatchObject({organization,rights,expected:0,entry:{actor:rights.actor,source:"export"}});
});


it("normalizes accidental outer whitespace on the server credential and logs only safe diagnostics",async()=>{
  const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  try{
    const send=vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(rights))
      .mockResolvedValueOnce(new Response("sensitive response must not be logged",{status:401}));
    const result=await workspaceRequest(call(),{...config,secret:"  "+config.secret+"\n"},send);
    expect(result.status).toBe(503);
    expect(new Headers(send.mock.calls[1][1]?.headers).get("apikey")).toBe(config.secret);
    expect(warn).toHaveBeenCalledWith("CNS workspace failure",{stage:"cns_load",upstreamStatus:401});
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/sensitive response|sb_secret|user-token/);
  }finally{warn.mockRestore();}
});

it("previews, commits and updates a synthetic import through paginated server commands without publishing workspace data",async()=>{
  const editor={role:"Admin",actor:rights.actor,create:true,update:true};
  const state={...initial(),work:{}} as import("./cns-model").State;
  let writes=0;
  const send=vi.fn<typeof fetch>(async(endpoint,opts)=>{
    const name=String(endpoint).split("/").pop(),args=JSON.parse(String(opts?.body));
    if(name==="cns_rights")return Response.json(editor);
    if(name==="cns_read_page"){
      expect(new Headers(opts?.headers).get("authorization")).toBe("Bearer user-token");
      const counts={jobs:Object.keys(state.jobs).length,rows:Object.keys(state.rows).length,work:Object.keys(state.work!).length};
      if(args.section==="meta")return Response.json({version:state.version,rights:editor,logs:state.logs,settings:state.settings,counts});
      expect(args.expected_version).toBe(state.version);
      const section=args.section as "jobs"|"rows"|"work";
      return Response.json({version:state.version,data:Object.fromEntries(Object.entries(state[section]!).slice(args.page_offset,args.page_offset+1000))});
    }
    if(name==="cns_command_links"){
      expect(args.expected_version).toBe(state.version);
      expect(new Headers(opts?.headers).get("apikey")).toBe(config.secret);
      return Response.json([]);
    }
    if(name==="cns_save"){
      expect(args.expected).toBe(state.version);
      expect(args.rights).toEqual(editor);
      const collections:Record<string,Record<string,unknown>>={source:state.rows,job:state.jobs,dispatch:state.work!};
      for(const change of args.changes){if(change.entity==="settings")state.settings=change.after;else collections[change.entity][change.key]=change.after;}
      state.version++;state.logs.unshift(args.entry);writes++;
      return new Response(null,{status:204});
    }
    throw Error("Unexpected RPC");
  });
  const headers=["Trip No","VIN Number","Load No","Regn No","Invoice Date","Dealer Name","Destination City","Exclusive Group","TRIP FREIGHT"];
  const cells=["TEST001","VINTEST001","LOAD1","XX01","2026-06-01","Synthetic Dealer","Synthetic City","GUJ","80"];
  const row={line:2,cells,fields:{trip:cells[0],vin:cells[1],load:cells[2],vehicle:cells[3],invoice:cells[4],dealer:cells[5],city:cells[6],group:cells[7],tripFreight:cells[8]}};
  const request=(op:string,fields:object={})=>workspaceRequest(new Request(config.origin+"/workspace",{method:"POST",headers:{origin:config.origin,authorization:"Bearer user-token","content-type":"application/json"},body:JSON.stringify({organization,request:{action:"cns",op,version:state.version,...fields}})}),{...config,paged:true},send);
  const data={source:"IMP-01",file:"synthetic.csv",headers,rows:[row]};
  const preview=await request("preview",data);
  expect(preview.status).toBe(200);expect((await preview.json()).log.inserted).toBe(1);expect(writes).toBe(0);
  const committed=await request("commit",data);
  expect(committed.status).toBe(200);expect(await committed.json()).toMatchObject({refresh:true,log:{inserted:1}});expect(writes).toBe(1);
  expect(await request("commit",data)).toHaveProperty("status",409);
  const job=Object.values(state.jobs).find(job=>job.active)!;
  expect(job.trip).toBe("TEST001");
  const updated=await request("manual",{rows:[{line:1,fields:{trip:job.trip,code:job.code,cns:"TESTCNS001",created:"2026-06-01"}}]});
  expect(updated.status).toBe(200);expect(await updated.json()).toMatchObject({refresh:true,log:{updated:1}});
  expect(Object.values(state.jobs).find(job=>job.active)?.cns).toBe("TESTCNS001");
  expect(writes).toBe(2);
  const stale=await request("manual",{version:0,rows:[{line:1,fields:{trip:job.trip,code:job.code,cns:"TESTCNS002",created:"2026-06-01"}}]});
  expect(stale.status).toBe(400);expect(writes).toBe(2);
  const beforeJobs=structuredClone(state.jobs),key=Object.keys(state.rows)[0],before=structuredClone(state.rows[key]);
  const calls=send.mock.calls.length;
  const fill=await request("dispatchFill",{reason:"Verified source report",dispatchFill:{key,values:[{key:"DUICNO",value:"000009"}]}});
  expect(fill.status).toBe(200);expect(writes).toBe(3);
  expect(state.rows[key].dispatchSupplement?.[0].value).toBe("000009");
  expect(state.rows[key].raw).toEqual(before.raw);expect(state.rows[key].fields).toEqual(before.fields);
  expect(state.jobs).toEqual(beforeJobs);
  expect(send.mock.calls.slice(calls).some(([endpoint])=>String(endpoint).endsWith("cns_command_links"))).toBe(false);
  expect((await request("dispatchFill",{reason:"Duplicate submission",dispatchFill:{key,values:[{key:"DUICNO",value:"999"}]}})).status).toBe(400);
  expect(writes).toBe(3);
  expect(send.mock.calls.some(([endpoint])=>String(endpoint).endsWith("cns_load"))).toBe(false);
});


it("reads only approved SOB projections with membership-scoped filters and no writes",async()=>{
  const editor={role:"Operations",actor:rights.actor,create:false,update:false};
  const payload={kind:"sob",id:"synthetic",approved:true,target:10,actual:12};
  const send=vi.fn<typeof fetch>(async(endpoint,opts)=>{
    if(String(endpoint).endsWith("cns_rights"))return Response.json(editor);
    const u=new URL(String(endpoint));
    expect(u.pathname).toBe("/rest/v1/dispatch_work");
    expect(u.searchParams.get("org_id")).toBe("eq."+organization);
    expect(u.searchParams.get("kind")).toBe("eq.sob");
    expect(u.searchParams.get("payload->>approved")).toBe("eq.true");
    expect(opts?.method).toBe("GET");
    expect(new Headers(opts?.headers).get("apikey")).toBe(config.secret);
    return Response.json([{payload}],{headers:{"content-range":"0-0/1"}});
  });
  const response=await workspaceRequest(call("sobRead"),{...config,paged:true},send);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({snapshots:[payload],rights:editor});
  expect(send).toHaveBeenCalledTimes(2);
  send.mockResolvedValueOnce(Response.json(rights));
  expect((await workspaceRequest(call("sobRead"),{...config,paged:true},send)).status).toBe(403);
  expect(send).toHaveBeenCalledTimes(3);
});
it("paginates the SOB-only projection without dropping archived revisions",async()=>{
  const editor={role:"Admin",actor:rights.actor,create:true,update:true};
  const reports=Array.from({length:501},(_,i)=>({kind:"sob",id:String(i),approved:true}));
  const send=vi.fn<typeof fetch>(async(endpoint)=>{
    if(String(endpoint).endsWith("cns_rights"))return Response.json(editor);
    const offset=Number(new URL(String(endpoint)).searchParams.get("offset"));
    return Response.json(reports.slice(offset,offset+500).map(payload=>({payload})),{headers:{"content-range":offset+"-"+Math.min(offset+499,500)+"/501"}});
  });
  const response=await workspaceRequest(call("sobRead"),{...config,paged:true},send);
  expect(response.status).toBe(200);
  expect((await response.json()).snapshots).toEqual(reports);
  expect(send).toHaveBeenCalledTimes(3);
});
it("falls back to work pages only on missing projection permissions",async()=>{
  const editor={role:"Admin",actor:rights.actor,create:true,update:true};
  const payload={kind:"sob",id:"saved",approved:true};
  const send=vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(editor))
    .mockResolvedValueOnce(new Response(null,{status:403}))
    .mockResolvedValueOnce(Response.json({version:7,rights:editor,logs:[],settings:null,counts:{jobs:10000,rows:20000,work:2}}))
    .mockResolvedValueOnce(Response.json({version:7,data:{saved:payload,other:{kind:"batch"}}}));
  const response=await workspaceRequest(call("sobRead"),{...config,paged:true},send);
  expect(response.status).toBe(200);
  expect((await response.json()).snapshots).toEqual([payload]);
  expect(send.mock.calls.slice(2).map(([,options])=>JSON.parse(String(options?.body)).section)).toEqual(["meta","work"]);
});

it("fetches only revisions after an authorized SOB cache cursor",async()=>{
  const editor={role:"Operations",actor:rights.actor,create:false,update:false};
  const payload={kind:"sob",id:"new-report",approved:true,version:43};
  const request=new Request(config.origin+"/api/cns",{method:"POST",headers:{origin:config.origin,authorization:"Bearer user-token","content-type":"application/json"},
    body:JSON.stringify({organization,request:{action:"cns",op:"sobRead",sinceVersion:42}})});
  const send=vi.fn<typeof fetch>(async(endpoint,opts)=>{
    if(String(endpoint).endsWith("cns_rights"))return Response.json(editor);
    const url=new URL(String(endpoint));
    expect(url.searchParams.get("version")).toBe("gt.42");
    expect(url.searchParams.get("org_id")).toBe("eq."+organization);
    expect(opts?.method).toBe("GET");
    return Response.json([{payload}],{headers:{"content-range":"0-0/1"}});
  });
  const response=await workspaceRequest(request,{...config,paged:true},send);
  expect(response.status).toBe(200);
  expect(response.headers.get("server-timing")).toMatch(/^sob;dur=/);
  expect(await response.json()).toEqual({snapshots:[payload],rights:editor,delta:true});
  expect(send).toHaveBeenCalledTimes(2);
});
it("rejects an invalid revision cursor before the privileged SOB query",async()=>{
  const editor={role:"Admin",actor:rights.actor,create:true,update:true};
  const request=new Request(config.origin+"/api/cns",{method:"POST",headers:{origin:config.origin,authorization:"Bearer user-token","content-type":"application/json"},
    body:JSON.stringify({organization,request:{action:"cns",op:"sobRead",sinceVersion:"42"}})});
  const send=vi.fn<typeof fetch>().mockResolvedValue(Response.json(editor));
  expect((await workspaceRequest(request,{...config,paged:true},send)).status).toBe(400);
  expect(send).toHaveBeenCalledTimes(1);
});
