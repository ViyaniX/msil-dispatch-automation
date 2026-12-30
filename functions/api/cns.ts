import {workspaceRequest} from "../../lib/cns-service";

type Bindings={
  TLI_ORIGIN:string; NEXT_PUBLIC_TLI_ORG_ID:string; NEXT_PUBLIC_SUPABASE_URL:string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY:string; TLI_DB_SECRET:string;
};
export function onRequest({request,env}:{request:Request;env:Bindings}){
  return workspaceRequest(request,{
    origin:env.TLI_ORIGIN,organization:env.NEXT_PUBLIC_TLI_ORG_ID,url:env.NEXT_PUBLIC_SUPABASE_URL,
    publicKey:env.NEXT_PUBLIC_SUPABASE_ANON_KEY,secret:env.TLI_DB_SECRET,paged:true
  });
}
