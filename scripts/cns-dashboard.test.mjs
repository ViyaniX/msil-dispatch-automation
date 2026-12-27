import test from 'node:test';
import assert from 'node:assert/strict';
import {creationActivity,dashboardCounts,dashboardMovements,percent} from '../lib/cns-dashboard-metrics.ts';
const base={origin:'BID',code:'1068',eligible:'2026-01-01',issues:[],cns:'CNS001',created:'2026-12-28',erp:'Matched'};
test('CNS dashboard preserves existing count semantics and separates ready backlog from other pending jobs',()=>{
 const records=[base,{...base,code:'1070',cns:'',created:'',erp:'Verification Pending'},
  {...base,code:'1069',cns:'CNS',created:'',erp:'Mismatch Found'},
  {...base,origin:'TVPB',eligible:'',code:'1234',cns:'',created:'',erp:'Not Found in ERP'},
  {...base,eligible:'',code:'UNKNOWN',erp:''}];
 const c=dashboardCounts(records);
 assert.deepEqual([c.jobs.length,c.eligible.length,c.nonEligible.length,c.created.length,c.pending.length,c.matched.length,c.exceptions.length,c.unverified.length,c.ready.length],[5,3,2,2,3,1,2,2,2]);
 assert.equal(percent(c.created.length,c.jobs.length),40);
 assert.equal(percent(0,0),0);
 const groups=dashboardMovements(records);
 for(const k of ['jobs','created','pending','ready','matched','exceptions'])assert.equal(groups.reduce((n,g)=>n+g[k].length,0),c[k].length);
 assert.equal(groups.find(g=>g.name==='Primary review').jobs.length,1);
});
test('activity uses creation date rather than dispatch date, zero-fills dates and respects period window',()=>{
 const items=[base,{...base,origin:'TVPB',created:'2026-12-27'},{...base,created:'2026-12-15'},
 {...base,created:'2026-12-14'},{...base,created:'2026-02-30'},{...base,cns:'',created:'2026-12-28'}];
 const daily=creationActivity(items,'Daily');
 assert.equal(daily.length,14);assert.equal(daily[0].date,'2026-12-15');assert.equal(daily.at(-1).date,'2026-12-28');
 assert.equal(daily.reduce((n,b)=>n+b.primary.length+b.secondary.length,0),3);
 assert.equal(daily.at(-2).secondary.length,1);
 assert.equal(daily[1].primary.length,0);
 const weekly=creationActivity(items,'Weekly');
 assert.equal(weekly.at(-1).date,'2026-12-28');
 assert.equal(weekly.at(-1).until,'2027-01-03');
 assert.equal(weekly.at(-2).secondary.length,1);
 const monthly=creationActivity(items,'Monthly');
 assert.equal(monthly[0].date,'2026-01-01');assert.equal(monthly.at(-1).date,'2026-12-01');
 assert.equal(monthly.at(-1).primary.length,3);
 assert.deepEqual(creationActivity([],'Daily'),[]);
});
test('calendar activity crosses years and keeps month and Monday boundaries',()=>{
 const items=[{...base,created:'2027-01-01'},{...base,created:'2026-12-31'}];
 assert.equal(creationActivity(items,'Monthly').at(-2).primary.length,1);
 assert.equal(creationActivity(items,'Weekly').at(-1).date,'2026-12-28');
 assert.equal(creationActivity(items,'Weekly').at(-1).primary.length,2);
});
