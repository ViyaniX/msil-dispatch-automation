import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {cloudFolders,cloudName,cloudReady,cloudReceipt,draftName,dueDay,publishDraft} from "../lib/cns-cloud-mail.ts";
test("India scheduling cutoff at 17:30, including month/year rollover",()=>{
  assert.equal(dueDay(Date.parse("2026-12-31T17:29:59+05:30")),"2026-12-31");
  assert.equal(dueDay(Date.parse("2026-12-31T17:30:00+05:30")),"2027-01-01");
});
test("current draft is replaced and receipt identifies the exact published items",()=>{
  const dir=mkdtempSync(join(tmpdir(),"cns-cloud-")),old=process.env.TLI_MAIL_CLOUD_SCHEDULER;
  try{
    for(const name of cloudFolders)mkdirSync(join(dir,name));
    process.env.TLI_MAIL_CLOUD_SCHEDULER="1";
    assert.equal(cloudReady(dir),true);
    const batch="synthetic-test",first={batchId:batch,itemKeys:["trip1"]},second={batchId:batch,itemKeys:["trip1","trip2"]};
    publishDraft(dir,first);
    const name=cloudName(batch);
    writeFileSync(join(dir,"Processing",name),JSON.stringify(first));
    publishDraft(dir,second);
    assert.deepEqual(JSON.parse(readFileSync(join(dir,"Scheduled",draftName),"utf8")),second);
    assert.equal(cloudReceipt(dir,batch),"Processing");
    writeFileSync(join(dir,"Sent",name),JSON.stringify(first));
    assert.deepEqual(cloudReceipt(dir,batch),{status:"Sent",itemKeys:["trip1"]});
    writeFileSync(join(dir,"Failed",cloudName("failed")),JSON.stringify({batchId:"failed",itemKeys:["trip3","trip3"]}));
    assert.deepEqual(cloudReceipt(dir,"failed"),{status:"Review required",itemKeys:["trip3"]});
    writeFileSync(join(dir,"Sent",cloudName("bad")),JSON.stringify({batchId:"wrong",itemKeys:["trip4"]}));
    assert.throws(()=>cloudReceipt(dir,"bad"),/Invalid cloud delivery receipt/);
    assert.equal(cloudReceipt(dir,"missing"),undefined);
  }finally{
    if(old===undefined)delete process.env.TLI_MAIL_CLOUD_SCHEDULER;else process.env.TLI_MAIL_CLOUD_SCHEDULER=old;
    rmSync(dir,{recursive:true,force:true});
  }
});
