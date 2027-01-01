import {expect,it} from "vitest";
import {readWorkspaceBody} from "./cns-limits";
it("counts UTF-8 bytes and rejects streamed oversized data without relying on a content-length header",async()=>{
  const bytes=new TextEncoder().encode("é".repeat(6));
  const stream=new ReadableStream<Uint8Array>({start(controller){controller.enqueue(bytes);controller.close();}});
  const req=new Request("https://portal.example/api",{method:"POST",body:stream,duplex:"half"} as RequestInit);
  expect(await readWorkspaceBody(req,11)).toBeNull();
  expect(await readWorkspaceBody(new Request("https://portal.example/api",{method:"POST",body:"é"}),2)).toBe("é");
});
