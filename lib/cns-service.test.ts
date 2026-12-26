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
