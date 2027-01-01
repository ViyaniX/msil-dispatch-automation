import {describe,expect,it} from "vitest";
import {hostedAccountRequest} from "./hosted-accounts";
import {hostedLoginEmail,validHostedPassword} from "./hosted-login";

const organization="11111111-1111-4111-8111-111111111111";
const actor="22222222-2222-4222-8222-222222222222";
const member="33333333-3333-4333-8333-333333333333";
const config={origin:"https://portal.example",organization,url:"https://db.example",publicKey:"test-public",secret:"test-private"};
const credentials={organization,email:"test.operator@example.test",password:"synthetic-strong-123",role:"Operations"};
function request(input=credentials,origin=config.origin,authorization="Bearer synthetic-token"){
  return new Request(config.origin+"/api/accounts",{method:"POST",headers:{origin,authorization,"Content-Type":"application/json"},body:JSON.stringify(input)});
}
function mock(role="Admin",failLink=false){
  const calls:string[]=[];
  const send:typeof fetch=async(input,init)=>{
    calls.push(String(input));
    if(String(input).endsWith("/cns_rights"))return Response.json({role,actor});
    if(String(input).endsWith("/admin/users")){
      expect(new Headers(init?.headers).get("apikey")).toBe(config.secret);
      expect(JSON.parse(String(init?.body))).toEqual({email:credentials.email,password:credentials.password,email_confirm:true});
      return Response.json({id:member});
    }
    if(String(input).endsWith("/add_hosted_member")){
      expect(JSON.parse(String(init?.body))).toEqual({organization,member,member_role:credentials.role,actor});
      return new Response(null,{status:failLink?403:204});
    }
    throw new Error("Unexpected request");
  };
  return {send,calls};
}
describe("hosted password and account security",()=>{
  it("supports work username or email and rejects weak passwords",()=>{
    expect(hostedLoginEmail("Test.User")).toBe("test.user@transystem.co.in");
    expect(hostedLoginEmail("test.user@example.test")).toBe("test.user@example.test");
    expect(hostedLoginEmail("bad user")).toBeNull();
    expect(validHostedPassword("weak")).toBe(false);
  });
  it("blocks missing authorization and wrong origin before upstream traffic",async()=>{
    const {send,calls}=mock();
    expect((await hostedAccountRequest(request(credentials,"https://other.example"),config,send)).status).toBe(403);
    expect((await hostedAccountRequest(request(credentials,config.origin,""),config,send)).status).toBe(401);
    expect(calls).toHaveLength(0);
  });
  it("blocks operations users before privileged requests",async()=>{
    const {send,calls}=mock("Operations");
    expect((await hostedAccountRequest(request(),config,send)).status).toBe(403);
    expect(calls).toHaveLength(1);
  });
  it("rejects other roles, foreign organizations and weak passwords",async()=>{
    for(const body of [{...credentials,role:"Billing"},{...credentials,organization:member},{...credentials,password:"weak"}]){
      const {send,calls}=mock();
      expect((await hostedAccountRequest(request(body),config,send)).status).toBe(400);
      expect(calls).toHaveLength(1);
    }
  });
  it("only creates a confirmed Auth identity then links its membership",async()=>{
    const {send,calls}=mock();
    expect((await hostedAccountRequest(request(),config,send)).status).toBe(201);
    expect(calls).toHaveLength(3);
  });
  it("reports an unlinked identity without claiming success",async()=>{
    const {send,calls}=mock("Admin",true);
    expect((await hostedAccountRequest(request(),config,send)).status).toBe(503);
    expect(calls).toHaveLength(3);
  });
});

it("rejects an oversized declared account request before upstream authentication",async()=>{
  const {send,calls}=mock();
  const oversized=request();
  oversized.headers.set("content-length","8193");
  const response=await hostedAccountRequest(oversized,config,send);
  expect(response.status).toBe(413);
  expect(calls).toHaveLength(0);
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
});
