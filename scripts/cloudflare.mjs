import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,readdirSync} from "node:fs";

const env=process.env;
const url=env.NEXT_PUBLIC_SUPABASE_URL;
const key=env.NEXT_PUBLIC_SUPABASE_ANON_KEY||"";
const org=env.NEXT_PUBLIC_TLI_ORG_ID||"";
function publicKey(value){
  if(/^sb_publishable_[\w-]+$/.test(value))return true;
  try{return JSON.parse(Buffer.from(value.split(".")[1],"base64url").toString()).role==="anon";}
  catch{return false;}
}
if(env.NEXT_PUBLIC_AUTH_MODE!=="supabase"||env.NEXT_PUBLIC_CNS_BACKEND!=="cloudflare"||
   !/^https:\/\/[a-z0-9.-]+$/i.test(url||"")||!publicKey(key)||
   !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(org)||env.LOCAL_PILOT==="1"){
  throw new Error("Check the public Pages build settings in docs/CLOUDFLARE.md. Only publishable or anon keys are permitted.");
}
if(process.argv[2]==="headers"){
  const scripts=new Set();
  for(const filename of readdirSync("out").filter(name=>name.endsWith(".html"))){
    const html=readFileSync("out/"+filename,"utf8");
    for(const [,body] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)){
      if(body)scripts.add("'sha256-"+createHash("sha256").update(body).digest("base64")+"'");
    }
  }
  const csp=["default-src 'none'","base-uri 'none'","object-src 'none'","frame-ancestors 'none'",
    "form-action 'self'","script-src 'self' "+[...scripts].join(" "),"style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:","font-src 'self'","connect-src 'self' "+url,"worker-src 'self' blob:","upgrade-insecure-requests"].join("; ");
  if(!scripts.size||csp.length>1950)throw new Error("Review the static script hashes and Pages header size.");
  writeFileSync("out/_headers",[
    "/*","  Content-Security-Policy: "+csp,"  X-Frame-Options: DENY","  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: no-referrer","  Cross-Origin-Opener-Policy: same-origin","  Cross-Origin-Resource-Policy: same-origin","  X-Permitted-Cross-Domain-Policies: none","  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=()",
    "  Strict-Transport-Security: max-age=31536000","  X-Robots-Tag: noindex, nofollow",""
  ].join("\n"));
  writeFileSync("out/_routes.json",JSON.stringify({version:1,include:["/api/*"],exclude:[]}));
}
