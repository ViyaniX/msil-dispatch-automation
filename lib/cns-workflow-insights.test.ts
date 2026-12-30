import {test} from 'vitest';
import type {Job,Log} from './cns-model.ts';
import assert from 'node:assert/strict';
import {cnsAging,parseCnsDrafts,mismatchFieldCounts,recentImportQuality} from './cns-workflow-insights.ts';
import {readHostedRequirements} from './cns-paged-read.ts';
const now=Date.parse('2026-12-30T12:00:00Z');
const job={active:true,trip:'123',code:'1068',origin:'BID',concern:'Primary',eligible:'2026-12-30T06:00:00Z',issues:[],cns:'',created:''} as unknown as Job;
test('SLA uses actual timestamp, excludes missing/future dates, and partitions pending',()=>{
 const jobs=[job,{...job,trip:'2',eligible:'2026-12-29T12:00:00Z'},{...job,trip:'3',eligible:'2026-12-29'},{...job,trip:'4',eligible:'',issues:['Invoice date']},{...job,trip:'5',eligible:'2026-12-31T00:00:00Z'}];
 const a=cnsAging(jobs,now);
 assert.equal(a.within.length,1);assert.equal(a.overdue.length,1);assert.equal(a.held.length,1);assert.equal(a.buckets[5].items.length,2);
 assert.equal(a.buckets[1].items.length,1);assert.equal(a.buckets[3].items.length,1);
});
test('completion uses only same CNS and actual last-24-hour audit time',()=>{
 const done={...job,cns:'CNS1',created:'2026-12-30'};
 const a=cnsAging([done],now,[{...done,recordedAt:'2026-12-30T08:00:00Z'}]);
 assert.equal(a.onTime.length,1);assert.equal(a.late.length,0);
 assert.equal(cnsAging([done],now,[{...done,cns:'OLD',recordedAt:'2026-12-30T08:00:00Z'}]).onTime.length,0);
});
test('Excel paste stages only unique editable records and never overwrites drafts',()=>{
 const p=parseCnsDrafts('Trip No.\tCNS Number\tCNS Date\n123\tCN-1\t30-Dec-2026',[job],{},'2026-12-30');
 assert.equal(p.errors.length,0);assert.equal(Object.values(p.drafts)[0].created,'2026-12-30');
 assert.equal(Object.keys(parseCnsDrafts('123\tCN-2\t2026-12-30',[job],p.drafts,'2026-12-30').drafts).length,0);
 assert.equal(Object.keys(parseCnsDrafts('123\tCN-2\t2026-12-31',[job],{},'2026-12-30').drafts).length,0);
 assert.equal(Object.keys(parseCnsDrafts('123\tCN-2\t2026-12-30\n999\tCN-3\t2026-12-30',[job],{},'2026-12-30').drafts).length,0);
});
test('mismatch counts use requirement keys, not duplicate difference rows',()=>{
 const d={field:'Dealer',system:'A',erp:'B'};
 assert.deepEqual(mismatchFieldCounts([{...job,differences:[d,d]},{...job,code:'1070',differences:[d]}]),[{field:'Dealer',count:2}]);
});
test('recent import warning only compares source and filename',()=>{
 const logs=[{source:'IMP-01',file:'a.xlsx',status:'Completed',at:'2026-12-30T00:00:00Z'}] as Log[];
 assert.equal(recentImportQuality(logs,'IMP-01','a.xlsx').sameFile,true);
 assert.equal(recentImportQuality(logs,'IMP-02','a.xlsx').sameFile,false);
});
test('dashboard reads only jobs and authorized metadata; rejects revision changes',async()=>{
 const meta={version:1,rights:{role:'Admin',actor:'a',create:true,update:true},logs:[],settings:null,counts:{jobs:1,rows:5000,work:9000}};
 const calls:string[]=[];
 const result=await readHostedRequirements(async p=>{calls.push(p.section);return p.section==='meta'?meta:{version:1,data:{a:job}}},'a');
 assert.deepEqual(calls,['meta','jobs','meta']);assert.equal(result.jobs.a.trip,'123');
 await assert.rejects(()=>readHostedRequirements(async p=>p.section==='meta'?meta:{version:2,data:{a:job}},'a'));
 await assert.rejects(()=>readHostedRequirements(async()=>meta,'other'));
});
