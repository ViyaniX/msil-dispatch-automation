import {afterCnsCommit} from "./cns-outlook";
import { NextRequest, NextResponse } from "next/server";
import { access, smsAccess, sessionSeconds, type Command } from "./access";

const cookie = "tli_pilot";

export function localJson(body:Record<string,unknown>, status:number) {
  return NextResponse.json(body,{status,headers:{
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff",
    "Cross-Origin-Resource-Policy":"same-origin",
  }});
}

export function rejectLocalRequest(request: NextRequest, requireSession=false) {
  if (process.env.NEXT_PUBLIC_AUTH_MODE === "supabase") {
    return localJson({error:"Local endpoints are disabled in Supabase mode."},403);
  }
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (!host || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) ||
      (site !== null && site !== "same-origin" && site !== "none") ||
      (origin !== null && origin !== request.nextUrl.protocol+"//"+host) ||
      (request.method !== "GET" && (request.headers.get("x-tli-request") !== "1" ||
       request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json"))) {
    return localJson({error:"Use the local TLI MSIL Digital workspace."},403);
  }
  // Skip buffering large anonymous uploads. access() still verifies every session in SQLite.
  if (requireSession && !request.cookies.get(cookie)?.value) {
    return localJson({error:"Your session ended. Sign in again."},401);
  }
}
export async function check(request: NextRequest, command: Command | "request" | "verify", input?: unknown) {
  const denied=rejectLocalRequest(request,command==="workspace");
  if(denied)return denied;
  const token=request.cookies.get(cookie)?.value || "";
  let result;
  try {
    result = command === "request" || command === "verify" ?
      await smsAccess(command,input,"next",{previousToken:token}) : access(command,token,input);
  } catch {
    // Do not expose storage paths, provider errors or request contents to the browser.
    return localJson({error:"The local service is unavailable. Refresh and try again."},503);
  }
  const operation=input as {action?:string;op?:string}|undefined;
  // Operations trackers do not issue CNS and must not prepare or submit mail.
  if(command==="workspace"&&!(operation?.action==="cns"&&operation.op==="operationsSave"))await afterCnsCommit(result,input);
  const response = localJson(result.body,result.status);
  if (result.token !== undefined) response.cookies.set(cookie,result.token,{
    httpOnly:true, sameSite:"strict", path:"/api", maxAge:result.token ? sessionSeconds : 0,
    secure:request.nextUrl.protocol === "https:",
  });
  return response;
}
