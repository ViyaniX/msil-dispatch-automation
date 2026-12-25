export const limits={
  fileBytes:25*1024*1024,
  pasteChars:5_000_000,
  rows:50_000,
  columns:128,
  cells:2_500_000,
  cellChars:512,
  requestBytes:40*1024*1024
} as const;

export const requestTooLarge="Mapped data exceeds 40 MB. Split the report by complete trips and preview each part.";
export const rowLimitMessage="Use up to 50,000 data rows plus a header. Split larger reports by complete trips.";

// Enforce the mapped request ceiling even when a client streams without Content-Length.
export async function readWorkspaceBody(req:Request,maxBytes:number=limits.requestBytes):Promise<string|null>{
  if(Number(req.headers.get("content-length"))>maxBytes)return null;
  if(!req.body)return "";
  const reader=req.body.getReader(),decoder=new TextDecoder();
  let bytes=0,text="";
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)return text+decoder.decode();
      bytes+=value.byteLength;
      if(bytes>maxBytes){
        await reader.cancel();
        return null;
      }
      text+=decoder.decode(value,{stream:true});
    }
  }finally{reader.releaseLock();}
}
