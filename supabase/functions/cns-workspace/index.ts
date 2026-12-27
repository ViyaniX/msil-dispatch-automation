import {workspaceRequest} from "../../../lib/cns-service.ts";

declare const Deno:{env:{get:(name:string)=>string|undefined};serve:(handler:(request:Request)=>Promise<Response>)=>void};
Deno.serve(req=>workspaceRequest(req,{
  origin:Deno.env.get("TLI_ORIGIN"),organization:Deno.env.get("TLI_ORG_ID"),
  url:Deno.env.get("SUPABASE_URL"),publicKey:Deno.env.get("SUPABASE_ANON_KEY"),
  secret:Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),paged:true
}));
