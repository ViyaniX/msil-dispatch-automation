import test from 'node:test';
import assert from 'node:assert/strict';
import {overviewCns,overviewTrend} from '../lib/overall-overview.ts';

const base={active:true,dispatch:'2026-12-01',origin:'BID',concern:'Primary',code:'1068',cns:'CNS1',created:'2026-12-02',erp:'Matched'};
test('CNS status groups reconcile with selected dispatch cohort and exclude undated/inactive/out-of-range jobs',()=>{
 const jobs=[base,{...base,cns:'',created:'',code:'1070'},{...base,code:'1069',erp:'Mismatch Found'},{...base,origin:'TVPB',concern:'Secondary',code:'1105',erp:'Verification Pending'},{...base,code:'',cns:'',created:''},{...base,dispatch:''},{...base,active:false},{...base,dispatch:'2026-11-30'}];
 const m=overviewCns(jobs,'2026-12-01','2026-12-27','');
 assert.deepEqual([m.required,m.created,m.pending,m.matched,m.exception,m.verification,m.undated],[5,3,2,1,1,1,1]);
 assert.equal(m.creationRate,60);
 for(const key of ['required','created','pending','matched','exception','verification'])assert.equal(m.groups.reduce((a,g)=>a+g[key],0),m[key]);
 assert.equal(overviewCns(jobs,'2026-12-01','2026-12-27','TVPB').required,1);
 assert.equal(overviewCns(jobs,'2025-01-01','2025-01-31','').creationRate,null);
});
test('monthly trend includes zero months, uses actual confirmed dispatch dates and caps at latest 12 calendar months',()=>{
 const rows=[{confirmed:true,dispatch:'2026-04-01',cluster:'BID'},{confirmed:true,dispatch:'2026-04-02',cluster:'TVPB'},{confirmed:false,dispatch:'2026-04-03',cluster:'BID'},{confirmed:true,dispatch:'2026-06-01',cluster:'BID'}];
 const result=overviewTrend(rows,'2026-04-01','2026-06-01','');
 assert.deepEqual(result,[{month:'2026-04',BID:1,TVPB:1},{month:'2026-05',BID:0,TVPB:0},{month:'2026-06',BID:1,TVPB:0}]);
 assert.equal(overviewTrend(rows,'2025-01-01','2026-12-27','').length,12);
 assert.equal(overviewTrend(rows,'2026-04-02','2026-04-30','BID')[0].BID,0);
 assert.deepEqual(overviewTrend(rows,'2026-04-30','2026-04-01',''),[]);
});
