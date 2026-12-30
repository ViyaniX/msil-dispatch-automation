
import {hashInput,monthlyRequest} from "./monthly-command.ts";
import {readWorkspaceBody,requestTooLarge} from "./cns-limits.ts";
import {initial,type State} from "./cns-model.ts";
import {allowed,Invalid,runCns,type Rights} from "./cns-command.ts";
import type {DispatchRecord} from "./types.ts";

type ServiceConfig={
  origin?:string;
  organization?:string;
  url?:string;
  publicKey?:string;
  secret?:string;
};

const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

const operations=new Set([
  "dispatchCns",
  "dispatchEdit",
  "dispatchReview",
  "dispatchRollback",
  "sob",
  "read",
  "history",
  "preview",
  "commit",
  "manual",
  "correct",
  "review",
  "approveMismatchField",
  "note",
  "config",
  "export",
  "verify",
  "mapPrimaryTpt",
  "reprocessSecondary",
  "directDealers"
]);

export async function workspaceRequest(
  req:Request,
  config:ServiceConfig,
  send:typeof fetch=fetch
){
  const {origin,organization,url,publicKey,secret}=config;

  let stage="configuration";

  const headers=new Headers({
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff",
    "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'",
    "Vary":"Origin"
  });

  const reply=(body:unknown,status=200)=>
    Response.json(body,{status,headers});

  if(
    !origin||
    !/^https:\/\/[a-z0-9.-]+$/i.test(origin)||
    !organization||
    !uuid.test(organization)||
    !url||
    !/^https:\/\/[a-z0-9.-]+$/i.test(url)||
    !publicKey||
    !secret||
    secret===publicKey
  ){
    console.error("[CNS CONFIGURATION ERROR]",{
      originConfigured:!!origin,
      organizationConfigured:!!organization,
      organizationValid:!!organization&&uuid.test(organization),
      urlConfigured:!!url,
      publicKeyConfigured:!!publicKey,
      secretConfigured:!!secret,
      keysAreDifferent:publicKey!==secret
    });

    return reply({
      error:"Workspace configuration incomplete."
    },503);
  }

  if(req.headers.get("origin")!==origin)
    return reply({error:"Use the authorized portal."},403);

  headers.set("Access-Control-Allow-Origin",origin);
  headers.set(
    "Access-Control-Allow-Headers",
    "authorization, apikey, content-type, x-client-info"
  );
  headers.set("Access-Control-Allow-Methods","POST, OPTIONS");

  if(req.method==="OPTIONS")
    return new Response(null,{status:204,headers});

  if(req.method!=="POST")
    return reply({error:"POST required."},405);

  const auth=req.headers.get("authorization");

  if(!auth||!/^Bearer [^\s]+$/i.test(auth))
    return reply({error:"Sign in first."},401);

  if(
    req.headers.get("content-type")
      ?.split(";")[0].trim().toLowerCase()!=="application/json"
  )
    return reply({error:"JSON required."},415);

  try{
    stage="cns_rights";

    // Only a caller-scoped RPC may establish the organization role.
    // Never forward caller credentials to privileged operations.

    const rightsResponse=await send(
      url+"/rest/v1/rpc/cns_rights",
      {
        method:"POST",
        redirect:"error",
        headers:{
          apikey:publicKey,
          Authorization:auth,
          "Content-Type":"application/json"
        },
        body:JSON.stringify({organization})
      }
    );

    console.info("[CNS RIGHTS RESPONSE]",{
      status:rightsResponse.status,
      ok:rightsResponse.ok
    });

    if(!rightsResponse.ok)
      return reply({
        error:"Sign in with an active membership."
      },rightsResponse.status===401?401:403);

    stage="validate_rights";

    const rights:Rights=await rightsResponse.json();

    if(
      !rights||
      !allowed(rights)||
      !uuid.test(rights.actor)||
      typeof rights.create!=="boolean"||
      typeof rights.update!=="boolean"
    ){
      console.warn("[CNS RIGHTS VALIDATION FAILED]");
      return reply({error:"Access denied."},403);
    }

    stage="read_request_body";

    const text=await readWorkspaceBody(req);

    if(text===null)
      return reply({error:requestTooLarge},413);

    const body=JSON.parse(text);
    const request=body?.request;

    if(
      body?.organization!==organization||
      !operations.has(request?.op)||
      request.action!=="cns"
    )
      return reply({error:"Invalid workspace request."},400);

    if(
      (rights.role==="Management"&&
        !["history","read","export"].includes(request.op))||
      (["config","correct","review","approveMismatchField","mapPrimaryTpt"]
        .includes(request.op)&&rights.role!=="Admin")
    )
      return reply({error:"Access denied."},403);

    async function rpc(
      name:"cns_load"|"cns_save",
      args:object
    ){
      stage=name;

      const privileged=new Headers({
        apikey:secret!,
        "Content-Type":"application/json"
      });

      if(!secret!.startsWith("sb_secret_"))
        privileged.set("Authorization","Bearer "+secret);

      console.info("[CNS RPC START]",{
        function:name,
        keyType:secret!.startsWith("sb_secret_")
          ?"secret_key"
          :"legacy_key"
      });

      const res=await send(
        url+"/rest/v1/rpc/"+name,
        {
          method:"POST",
          redirect:"error",
          headers:privileged,
          body:JSON.stringify({organization,...args})
        }
      );

      console.info("[CNS RPC RESPONSE]",{
        function:name,
        status:res.status,
        ok:res.ok
      });

      if(!res.ok){
        console.error("[CNS RPC FAILED]",{
          function:name,
          status:res.status,
          statusText:res.statusText
        });

        throw new Error(
          `Database RPC ${name} failed: ${res.status}`
        );
      }

      stage=name+"_response";

      return name==="cns_save"?null:res.json();
    }

    if(request.op==="history"){
      if(
        typeof request.key!=="string"||
        !request.key||
        request.key.length>512
      )
        throw new Invalid("Invalid history key.");

      return reply(
        await rpc("cns_load",{history_key:request.key})
      );
    }

    const {links,...state}:State&{links:DispatchRecord[]}=
      await rpc("cns_load",{});

    stage="initialize_workspace";

    state.organization=organization;
    state.settings??=initial().settings;

    if(request.op==="read"){
      console.info("[CNS WORKSPACE LOADED]");
      return reply({state,rights});
    }

    stage="calculate_request_hash";

    const hash=monthlyRequest(request)
      ?Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(hashInput(request))
          )
        )
      ).map(n=>n.toString(16).padStart(2,"0")).join("")
      :"";

    stage="run_cns_command";

    const result=runCns(
      state,
      request,
      rights,
      Date.now(),
      links,
      hash
    );

    if(request.op==="preview")
      return reply({
        log:result.log,
        changes:result.changes.slice(0,100),
        total:result.changes.length,
        proposals:result.proposals
      });

    if(monthlyRequest(request)&&!result.changes.length)
      return reply({
        error:"Already imported. No new records."
      },409);

    await rpc("cns_save",{
      rights,
      expected:state.version,
      entry:result.log,
      changes:result.changes
    });

    console.info("[CNS WORKSPACE SAVED]");

    return reply({
      state:result.state,
      rights,
      log:result.log
    });

  }catch(e){

    console.error("[CNS WORKSPACE ERROR]",{
      stage,
      name:e instanceof Error?e.name:"UnknownError"
    });

    if(e instanceof Invalid)
      return reply({
        error:e.message
      },e.message==="Access denied."?403:400);

    if(e instanceof SyntaxError)
      return reply({
        error:"Invalid request."
      },400);

    return reply({
      error:"Workspace request failed. Refresh and check your connection or permissions."
    },503);
  }
}
