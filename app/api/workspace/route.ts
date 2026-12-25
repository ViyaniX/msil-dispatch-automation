import {NextRequest,NextResponse} from "next/server";
import {check,rejectLocalRequest} from "../../../lib/local";
import {readWorkspaceBody,requestTooLarge} from "../../../lib/cns-limits";

export async function POST(req:NextRequest){
  const denied=rejectLocalRequest(req);
  if(denied)return denied;
  const body=await readWorkspaceBody(req);
  if(body===null)return NextResponse.json({error:requestTooLarge},{status:413});
  let input:unknown;
  try{input=JSON.parse(body);}
  catch{return NextResponse.json({error:"Invalid or incomplete request. Reopen the file and retry."},{status:400});}
  return check(req,"workspace",input);
}
