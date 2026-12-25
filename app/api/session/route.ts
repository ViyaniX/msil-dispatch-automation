import { NextRequest, NextResponse } from "next/server";
import { check, rejectLocalRequest } from "../../../lib/local";
import { readWorkspaceBody } from "../../../lib/cns-limits";

export function GET(req: NextRequest) { return check(req,"session"); }
export async function POST(req: NextRequest) {
  const denied=rejectLocalRequest(req);
  if(denied)return denied;
  const text=await readWorkspaceBody(req,8192);
  if(text===null)return NextResponse.json({error:"Account request too large."},{status:413});
  let json;
  try{json=JSON.parse(text);}catch{json=null;}
  if (json && typeof json === "object") {
    const {action,...input} = json;
    if (action === "password" || action === "request" || action === "verify" || action === "logout") return check(req,action,input);
  }
  return NextResponse.json({error:"Unknown account action."},{status:400});
}
