import test from "node:test";
import assert from "node:assert/strict";
import {reportHtml,reportSubject,reportScopes} from "../lib/cns-mail-format.ts";
test("preserves approved format and uses only new eligible body rows",()=>{
 const jobs=[
  {trip:"SYNTHETIC-1",origin:"BID",code:"1068",cns:"DEMO-1",created:"2026-12-27",amount:123456},
  {trip:"SYNTHETIC-2",origin:"TVPB",code:"1105",cns:"DEMO-2",created:"2026-12-25",consignor:"Demo & Transport",amount:987654}
 ];
 const html=reportHtml(jobs,"2026-12-27");
 assert.match(html,/Primary Movement — BID/);
 assert.match(html,/Secondary Movement — TVPB/);
 assert.match(html,/Demo &amp; Transport/);
 assert.doesNotMatch(html,/123456|987654|Freight Amount|Cumulative CNS Summary/);
 assert.match(html,/width="100%"/);
 assert.doesNotMatch(html,/Thanks &amp; Regards|Vinay Kumar|mailto:|tel:/);
 assert.match(html,/complete CNS details\.<\/p><table/);
 assert.equal(reportSubject(jobs,"2026-12-27"),"TLI – MSIL | CNS Creation Report | 27-Dec-2026 | 2 New CNS");
 const reports=reportScopes([...jobs,{...jobs[0],trip:"OLDER",created:"2026-04-01"}],jobs,"2026-12-27");
 assert.deepEqual(reports.map(x=>[x.name,x.items.length]),[["MSIL_CNS_2026-12.xlsx",2],["MSIL_CNS_FY_2026-2027.xlsx",3]]);
});

