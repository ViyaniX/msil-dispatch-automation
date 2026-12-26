import {hostedLoginEmail,validHostedPassword} from "./hosted-login.ts";

type Config={origin?:string;organization?:string;url?:string;publicKey?:string;secret?:string};
const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
async function smallBody(req:Request){
  if(!req.body)return null;
  const reader=req.body.getReader(), decoder=new TextDecoder();
  let size=0,text="";
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)return text+decoder.decode();
      size+=value.byteLength;
      if(size>8192){await reader.cancel();return null;}
      text+=decoder.decode(value,{stream:true});
    }
  }finally{reader.releaseLock();}
}
export async function hostedAccountRequest(req:Request,config:Config,send:typeof fetch=fetch){
  const {origin,organization,url,publicKey,secret}=config;
  const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"};
  const reply=(body:unknown,status=200)=>Response.json(body,{status,headers});
  if(!origin||!/^https:\/\/[a-z0-9.-]+$/i.test(origin)||!organization||!uuid.test(organization)||
    !url||!/^https:\/\/[a-z0-9.-]+$/i.test(url)||!publicKey||!secret||secret===publicKey)return reply({error:"Account service is not configured."},503);
  if(req.headers.get("origin")!==origin)return reply({error:"Use the authorized portal."},403);
  if(req.method!=="POST")return reply({error:"POST required."},405);
  if(req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return reply({error:"JSON required."},415);
  const auth=req.headers.get("authorization");
  if(!auth||!/^Bearer [^\s]+$/i.test(auth))return reply({error:"Sign in first."},401);
  try{
    const rightsResponse=await send(url+"/rest/v1/rpc/cns_rights",{method:"POST",redirect:"error",
      headers:{apikey:publicKey,Authorization:auth,"Content-Type":"application/json"},body:JSON.stringify({organization})});
    if(!rightsResponse.ok)return reply({error:"Administrator access required."},rightsResponse.status===401?401:403);
    const rights=await rightsResponse.json();
    if(rights?.role!=="Admin"||typeof rights.actor!=="string"||!uuid.test(rights.actor))return reply({error:"Administrator access required."},403);
    const raw=await smallBody(req);
    if(raw===null)return reply({error:"Request too large."},413);
    const body=JSON.parse(raw);
    const email=typeof body?.email==="string"&&body.email.includes("@")?hostedLoginEmail(body.email):null;
    if(body?.organization!==organization||!email||!validHostedPassword(body.password)||!["Admin","Operations"].includes(body.role))
      return reply({error:"Enter a work email, a password of at least 12 characters and a valid role."},400);
    const privileged=new Headers({apikey:secret,"Content-Type":"application/json"});
    if(!secret.startsWith("sb_secret_"))privileged.set("Authorization","Bearer "+secret);
    const created=await send(url+"/auth/v1/admin/users",{method:"POST",redirect:"error",headers:privileged,
      body:JSON.stringify({email,password:body.password,email_confirm:true})});
    if(!created.ok)return reply({error:"Account could not be created. Check the email, password and whether the account already exists."},400);
    const account=await created.json();
    const member=account?.id;
    if(typeof member!=="string"||!uuid.test(member))return reply({error:"Account created without a membership. Ask the administrator to review Auth users."},503);
    const linked=await send(url+"/rest/v1/rpc/add_hosted_member",{method:"POST",redirect:"error",headers:privileged,
      body:JSON.stringify({organization,member,member_role:body.role,actor: rights.actor})});
    // Never delete a user on an ambiguous network failure. Without an active
    // membership the new identity cannot read any operational records.
    if(!linked.ok)return reply({error:"Auth account created but no access was assigned. Ask the administrator to review the membership."},503);
    return reply({ok:true},201);
  }catch(e){
    if(e instanceof SyntaxError)return reply({error:"Invalid request."},400);
    return reply({error:"Account service failed. Review whether a new account was created before retrying."},503);
  }
}
