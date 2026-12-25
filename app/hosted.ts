import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { roles, type Role, type Session } from "../lib/permissions";

const organization = process.env.NEXT_PUBLIC_TLI_ORG_ID;
let client: SupabaseClient | undefined;
function connect() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !/^https:\/\/[a-z0-9.-]+$/i.test(url) || !key || key.startsWith("sb_secret_") || !organization) throw new Error("Supabase configuration is incomplete. Contact your administrator.");
  return client ??= createClient(url,key,{auth:{
    storage:window.sessionStorage, autoRefreshToken:false, detectSessionInUrl:false,
  }});
}

async function session(input: Record<string,unknown>): Promise<Session> {
  const db = connect();
  const signedOut = {user:null,setup:false};
  if (input.action==="logout") {
    const {error} = await db.auth.signOut({scope:"local"});
    if (error) throw new Error("Sign out failed.");
    return signedOut;
  }
  if (input.action==="request") {
    const {error} = await db.auth.signInWithOtp({phone:String(input.phone),options:{channel:"sms",shouldCreateUser:false}});
    if (error && error.status!==400 && error.status!==422) throw new Error("SMS could not be requested. Check your number or contact your administrator.");
    return signedOut;
  }
  if (input.action==="verify") {
    const {error} = await db.auth.verifyOtp({phone:String(input.phone),token:String(input.code),type:"sms"});
    if (error) throw new Error("Invalid or expired code. Request a new OTP if needed.");
  } else if (input.action) throw new Error("Contact your organization administrator for access.");
  const {data} = await db.auth.getSession();
  if (!data.session) return signedOut;
  const {data:{user}} = await db.auth.getUser();
  const {data:membership,error} = user ? await db.from("memberships").select("role").eq("org_id",organization)
    .eq("user_id",user.id).eq("active",true).maybeSingle() : {data:null,error:null};
  if (error || !membership || !user?.phone || !user.phone_confirmed_at || !roles.includes(membership.role)) {
    await db.auth.signOut({scope:"local"});
    throw new Error("No active membership was found for this organization.");
  }
  const role: Role = membership.role;
  return {user:{email:user.email || "+"+user.phone.replace(/^\+/, ""),role,expires:(data.session.expires_at ?? 0)*1000},setup:false};
}

export async function hostedRequest(url: string, body?: object): Promise<unknown> {
  const input = (body ?? {}) as Record<string,unknown>;
  if (url==="session") return session(input);
  const {user} = await session({});
  if (!user) {
    window.dispatchEvent(new Event("tli-expired"));
    throw new Error("Session ended.");
  }
  if (url==="workspace" && input.action==="cns") {
    if(input.op==="team"||input.op==="grant"||input.op==="links"){
      const {data,error}=await connect().rpc("cns_support",{organization,request:input});
      if(error)throw new Error("Check your CNS permissions and database migration.");
      return data;
    }
    if(process.env.NEXT_PUBLIC_CNS_BACKEND==="cloudflare"){
      const {data:{session:active}}=await connect().auth.getSession();
      if(!active)throw new Error("Session ended.");
      const response=await fetch("/api/cns",{
        method:"POST",redirect:"error",cache:"no-store",credentials:"omit",
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+active.access_token},
        body:JSON.stringify({organization,request:input})
      });
      if(response.status===401)window.dispatchEvent(new Event("tli-expired"));
      if(!response.headers.get("content-type")?.includes("application/json"))
        throw new Error("Cloudflare workspace unavailable. Check the Pages Function deployment.");
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Workspace request failed.");
      return result;
    }
    const {data,error}=await connect().functions.invoke("cns-workspace",{body:{organization,request:input}});
    if(error){
      const detail=await error.context?.json?.().catch(()=>null);
      throw new Error(detail?.error||"CNS service unavailable. Check permissions and deploy the CNS migration and Edge Function.");
    }
    return data;
  }
  if (url==="workspace" && user.role==="Admin" && ["accounts","assign","disable"].includes(String(input.action))) {
    const db=connect();
    if (input.action==="accounts") {
      const {data,error}=await db.rpc("team_directory",{organization});
      if (error) throw new Error("Cannot load team roles. Check the organization configuration.");
      return {accounts:data};
    }
    const {error}=await db.rpc("set_team_role",{organization,member:input.email,
      new_role:input.action==="disable" ? null : input.role});
    if (error) throw new Error("Role change rejected. Check membership and permissions.");
    return {ok:true};
  }
  throw new Error("This action is unavailable for your role.");
}
