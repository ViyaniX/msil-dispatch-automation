import type { NextRequest } from "next/server";
import { check, localJson, rejectLocalRequest } from "../../../lib/local";
import { readWorkspaceBody } from "../../../lib/cns-limits";

export function GET(req: NextRequest) { return check(req,"session"); }
export async function POST(req: NextRequest) {
  const denied=rejectLocalRequest(req);
  if(denied)return denied;
  const text=await readWorkspaceBody(req,8192);
  if(text===null)return localJson({error:"Account request too large."},413);
  let json;
  try{json=JSON.parse(text);}catch{json=null;}
  if (json && typeof json === "object") {
    const {action,...input} = json;
    if (action === "password" || action === "request" || action === "verify" || action === "logout") return check(req,action,input);
  }
  return localJson({error:"Unknown account action."},400);
}
