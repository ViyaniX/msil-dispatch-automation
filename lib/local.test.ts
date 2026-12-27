import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST as session } from "../app/api/session/route";
import { POST as workspace } from "../app/api/workspace/route";
import { access, smsAccess } from "./access";

// Only exercise the HTTP boundary here. No workstation data or external services.
vi.mock("./access",()=>({ access:vi.fn(), smsAccess:vi.fn(), sessionSeconds:28800 }));
vi.mock("./cns-outlook",()=>({afterCnsCommit:vi.fn()}));

const host="127.0.0.1:3000";
const origin="http://"+host;
function request(path:string,body?:string,overrides:Record<string,string>={},protocol="http") {
  return new NextRequest(protocol+"://"+host+"/api/"+path,{
    method:body===undefined?"GET":"POST",
    headers:{host,origin:protocol+"://"+host,"sec-fetch-site":"same-origin",
      "x-tli-request":"1","content-type":"application/json; charset=utf-8",...overrides},
    body,
  });
}
function privateResponse(response:Response,status:number) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("cross-origin-resource-policy")).toBe("same-origin");
}

beforeEach(()=>{vi.stubEnv("NEXT_PUBLIC_AUTH_MODE","local");});
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks();});

it("rejects foreign origins, same-site subresources, unsupported request formats and hosted access",async()=>{
  for(const headers of [
    {origin:"https://"+host}, {origin:"null"}, {origin:origin+"1"}, {host:"site.example"},
    {"sec-fetch-site":"cross-site"}, {"sec-fetch-site":"same-site"},
    {"x-tli-request":""}, {"content-type":"text/plain"},
  ] as Record<string,string>[]) {
    privateResponse(await session(request("session",'{"action":"logout"}',headers)),403);
  }
  privateResponse(await GET(request("session",undefined,{"sec-fetch-site":"same-site"})),403);
  vi.stubEnv("NEXT_PUBLIC_AUTH_MODE","supabase");
  privateResponse(await GET(request("session")),403);
  expect(access).not.toHaveBeenCalled();
});

it("rejects anonymous uploads before reading the body and keeps input errors private",async()=>{
  const anonymous=request("workspace","{}");
  privateResponse(await workspace(anonymous),401);
  expect(anonymous.bodyUsed).toBe(false);
  privateResponse(await workspace(request("workspace","{",{cookie:"tli_pilot=fixture"})),400);
  privateResponse(await session(request("session","{")),400);
  privateResponse(await session(request("session","a".repeat(8193))),413);
  expect(access).not.toHaveBeenCalled();
});

it("sets a scoped HttpOnly cookie, forwards the previous session only server-side and clears it on logout",async()=>{
  vi.mocked(smsAccess).mockResolvedValue({status:200,body:{setup:false},token:"next-fixture"});
  const response=await session(request("session",'{"action":"verify","code":"123456"}',
    {cookie:"tli_pilot=prior-fixture"},"https"));
  expect(smsAccess).toHaveBeenCalledWith("verify",{code:"123456"},"next",{previousToken:"prior-fixture"});
  privateResponse(response,200);
  expect(await response.json()).toEqual({setup:false});
  expect(response.cookies.get("tli_pilot")).toMatchObject({
    value:"next-fixture",path:"/api",secure:true,httpOnly:true,sameSite:"strict",maxAge:28800,
  });
  vi.mocked(access).mockReturnValue({status:200,body:{user:null},token:""});
  const logout=await session(request("session",'{"action":"logout"}',{cookie:"tli_pilot=next-fixture"},"https"));
  expect(access).toHaveBeenCalledWith("logout","next-fixture",{});
  expect(logout.cookies.get("tli_pilot")).toMatchObject({value:"",path:"/api",maxAge:0});
});

it("keeps service diagnostics out of API responses",async()=>{
  vi.mocked(access).mockImplementation(()=>{throw new Error("simulated storage detail");});
  const response=await GET(request("session"));
  privateResponse(response,503);
  expect(await response.text()).not.toContain("simulated storage detail");
});
