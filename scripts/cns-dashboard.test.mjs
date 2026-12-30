import test from 'node:test';
import assert from 'node:assert/strict';
import {activityWindow,creationActivity,dashboardCounts,dashboardErpVerdicts,dashboardMovements,percent} from '../lib/cns-dashboard-metrics.ts';
import {dashboardReport,pick} from '../lib/cns-reports.ts';
const base={active:true,origin:'BID',code:'1068',eligible:'2026-01-01',issues:[],cns:'CNS001',created:'2026-12-28',erp:'Matched'};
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
 const now=Date.parse('2026-12-28T12:00:00+05:30');
 const daily=creationActivity(items,'Daily',now);
 assert.equal(daily.length,14);assert.equal(daily[0].date,'2026-12-15');assert.equal(daily.at(-1).date,'2026-12-28');
 assert.equal(daily.reduce((n,b)=>n+b.primary.length+b.secondary.length,0),3);
 assert.equal(daily.at(-2).secondary.length,1);
 assert.equal(daily[1].primary.length,0);
 const weekly=creationActivity(items,'Weekly',now);
 assert.equal(weekly.at(-1).date,'2026-12-28');
 assert.equal(weekly.at(-1).until,'2026-12-28');
 assert.equal(weekly.at(-2).secondary.length,1);
 const monthly=creationActivity(items,'Monthly',now);
 assert.equal(monthly[0].date,'2026-01-01');assert.equal(monthly.at(-1).date,'2026-12-01');
 assert.equal(monthly.at(-1).primary.length,3);
 assert.equal(creationActivity([],'Daily',now).length,14);
});
test('calendar activity crosses years and keeps month and Monday boundaries',()=>{
 const items=[{...base,created:'2027-01-01'},{...base,created:'2026-12-31'}];
 const now=Date.parse('2027-01-01T12:00:00+05:30');
 assert.equal(creationActivity(items,'Monthly',now).at(-2).primary.length,1);
 assert.equal(creationActivity(items,'Weekly',now).at(-1).date,'2026-12-28');
 assert.equal(creationActivity(items,'Weekly',now).at(-1).primary.length,2);
});

test('daily calendar ends today in IST, even if last CNS was five days ago',()=>{
 const now=Date.parse('2026-12-30T00:15:00+05:30');
 const items=[{...base,created:'2026-12-25'},{...base,created:'2026-12-15'}];
 const b=creationActivity(items,'Daily',now);
 assert.equal(b[0].date,'2026-12-17');
 assert.equal(b.at(-1).date,'2026-12-30');
 assert.equal(b.at(-1).primary.length,0);
 assert.equal(b.reduce((n,v)=>n+v.primary.length,0),1);
});
test('rolling 24h is based on ERP import/manual save audit time, not document dates',()=>{
 const now=Date.parse('2026-12-30T11:30:00+05:30');
 const items=[
   {...base,trip:'P1',dispatch:'2026-10-01',created:'2026-10-02',time:'',recordedAt:'2026-12-29T06:00:00Z'},
   {...base,trip:'S1',origin:'TVPB',created:'2026-12-15',time:'',recordedAt:'2026-12-30T11:30:00+05:30'},
   {...base,trip:'OLD',created:'2026-12-30',time:'11:29',recordedAt:'2026-12-29T05:59:59Z'},
   {...base,trip:'FUTURE',recordedAt:'2026-12-30T06:00:01Z'},
   {...base,trip:'NOAUDIT',created:'2026-12-30',time:'09:00'},
   {...base,trip:'INVALID',recordedAt:'2026-12-30'},
   {...base,trip:'INACTIVE',recordedAt:'2026-12-30T05:00:00Z',active:false},
   {...base,trip:'P1',recordedAt:'2026-12-30T05:00:00Z'},
   {...base,trip:'PARTIAL',cns:'',recordedAt:'2026-12-30T05:00:00Z'},
 ];
 const b=creationActivity(items,'Last 24h',now);
 assert.equal(b.length,6);
 assert.equal(b[0].primary.length,1);
 assert.equal(b.at(-1).secondary.length,1);
 assert.equal(b.reduce((n,v)=>n+v.primary.length+v.secondary.length,0),2);
 assert.deepEqual(activityWindow('Last 24h',now),{from:'2026-12-29',to:'2026-12-30'});
});

test('ERP reconciliation displays the actual unverified verdict, with exclusive drill-downs',()=>{
 const pending={...base,cns:'',created:'',erp:'Manual Update Pending'};
 const incomplete={...base,created:'',erp:'Verification Pending'};
 const verify={...base,erp:'Verification Pending'};
 const missing={...base,erp:''};
 const unusual={...base,erp:'Import Review'};
 const mismatch={...base,erp:'Not Found in ERP'};
 const jobs=[base,pending,incomplete,verify,missing,unusual,mismatch];
 const rows=dashboardErpVerdicts(dashboardCounts(jobs));
 assert.deepEqual(rows.map(r=>[r.label,r.items.length]),[
  ['ERP Matched',1],['ERP Mismatch',1],['Pending CNS Creation',2],
  ['ERP Verification Pending',1],['ERP Status Not Recorded',1],['ERP status: Import Review',1]
 ]);
 assert.equal(rows.flatMap(r=>r.items).length,jobs.length);
 assert.equal(new Set(rows.flatMap(r=>r.items)).size,jobs.length);
 for(const row of rows)assert.deepEqual(pick(dashboardReport(row.label),row.items,{}),row.items);
 assert.deepEqual(dashboardErpVerdicts(dashboardCounts([base,pending])).map(r=>r.label),['ERP Matched','ERP Mismatch','Pending CNS Creation']);
});
