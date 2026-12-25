import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
import {workspaceRequest} from "../lib/cns-service";
import {initial} from "../lib/cns-model";

const origin="https://portal.example.org";
const url="https://project.example.org";
const organization="10000000-0000-4000-8000-000000000001";

test("Pages export enforces CSP and connects SMS sign-in to the hosted CNS handler",async({page})=>{
  test.setTimeout(90000);
  const policy=readFileSync("out/_headers","utf8").match(/Content-Security-Policy: (.+)/)![1];
  expect(policy).toContain("sha256-");
  expect(policy).not.toContain("unsafe-eval");
  const failures:string[]=[];
  const viewer={id:"10000000-0000-4000-8000-000000000002",phone:"15555550100",phone_confirmed_at:"2026-01-01T00:00:00Z"};
  let loaded=0;
  page.on("pageerror",e=>failures.push(e.message));
  page.on("console",msg=>{if(msg.type()==="error")failures.push(msg.text());});
  // No request may leave the synthetic browser. Auth and REST replies use fixtures.
  await page.route("**/*",async route=>{
    const req=route.request(),{pathname,origin:host}=new URL(req.url());
    if(host===url){
      const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"*, authorization","Access-Control-Allow-Methods":"GET,POST,OPTIONS"};
      if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
      if(pathname==="/auth/v1/otp")return route.fulfill({headers,json:{}});
      if(pathname==="/auth/v1/verify")return route.fulfill({headers,json:{access_token:"test-user",refresh_token:"fixture",expires_in:3600,token_type:"bearer",user:viewer}});
      if(pathname==="/auth/v1/user")return route.fulfill({headers,json:viewer});
      if(pathname==="/rest/v1/memberships")return route.fulfill({headers,json:[{role:"Management"}]});
    }
    if(host===origin&&pathname==="/api/cns"){
      const request=new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData()});
      const response=await workspaceRequest(request,{url,origin,organization,publicKey:"sb_publishable_fixture",secret:"sb_secret_fixture"},async(endpoint,init)=>{
        if(String(endpoint).endsWith("cns_rights")&&new Headers(init?.headers).get("authorization")==="Bearer test-user")
          return Response.json({role:"Management",actor:viewer.id,create:false,update:false});
        if(String(endpoint).endsWith("cns_load")){loaded++;return Response.json({...initial(),links:[]});}
        return new Response(null,{status:403});
      });
      return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
    }
    if(host===origin&&(pathname==="/"||pathname==="/transystem.png"||pathname.startsWith("/_next/static/")))
      return route.fulfill({path:"out"+(pathname==="/"?"/index.html":pathname),headers:{"Content-Security-Policy":policy}});
    failures.push(pathname);
    return route.abort();
  });
  await page.goto(origin);
  await page.getByLabel("Mobile number").fill("+15555550100",{timeout:15000});
  await page.getByText("Send OTP").click();
  await page.getByLabel("One-time password").fill("012345");
  await page.getByText("Verify and sign in").click();
  await expect(page.getByText("No CNS requirements yet")).toBeVisible({timeout:15000});
  expect(loaded).toBe(1);
  expect(failures).toEqual([]);
});
