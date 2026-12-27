import {afterCnsCommit} from "./cns-outlook";
import { NextRequest, NextResponse } from "next/server";
import { access, smsAccess, sessionSeconds, type Command } from "./access";

const cookie = "tli_pilot";
export function rejectLocalRequest(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_AUTH_MODE === "supabase") {
    return NextResponse.json({error:"Local endpoints are disabled in Supabase mode."},{status:403});
  }
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  if (!host || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) ||
      (origin && !["http://"+host,"https://"+host].includes(origin)) ||
      (request.method !== "GET" && (request.headers.get("x-tli-request") !== "1" ||
       request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json"))) {
    return NextResponse.json({error:"Use the local TLI MSIL Digital workspace."},{status:403});
  }
}
export async function check(request: NextRequest, command: Command | "request" | "verify", input?: unknown) {
  const denied=rejectLocalRequest(request);
  if(denied)return denied;
  const result = command === "request" || command === "verify" ? await smsAccess(command,input) : access(command,request.cookies.get(cookie)?.value || "",input);
  const operation=input as {action?:string;op?:string}|undefined;
  // Operations trackers do not issue CNS and must not prepare or submit mail.
  if(command==="workspace"&&!(operation?.action==="cns"&&operation.op==="operationsSave"))await afterCnsCommit(result,input);
  const response = NextResponse.json(result.body,{status:result.status,headers:{"Cache-Control":"private, no-store"}});
  if (result.token !== undefined) response.cookies.set(cookie,result.token,{
    httpOnly:true, sameSite:"strict", path:"/api", maxAge:result.token ? sessionSeconds : 0,
    secure:request.nextUrl.protocol === "https:",
  });
  return response;
}
