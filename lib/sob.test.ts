import {describe,expect,it} from "vitest";
import {parseSob,parseHistoricalSob,latestSob,sobRevisions,sameSob,quarter} from "./sob";
import {initial} from "./cns-model";
import {runCns} from "./cns-command";
import type {Snapshot} from "./monthly";
const grid=[["ROUTE","GROUP CODE","SOB","REQUIRED","INVOICED","ACHIEVEMENTS","EXCESS/SHORTFALL"],["MP","TVPN","1.7","35","40","40","5"],["MP TOTAL","","","35","40","40","5"],["WEST","GUJ","3.1","29","26","26","-3"]];
const now=Date.parse("2026-12-30T12:00:00Z"),rights={role:"Admin",actor:"test-admin",create:true,update:true};
describe("SOB import and revision history",()=>{
  it("parses group rows without double-counting subtotals",()=>{
    const rows=parseSob(grid,"BID","2026-12-30","sample.xls");
    expect(rows).toHaveLength(2);expect(rows[0]).toMatchObject({target:35,actual:40,sobPercent:1.7,from:"2026-12-01",to:"2026-12-31"});
    expect(parseSob([grid[0],["","KERL",".2","15.106","202","202","186.894"]],"TVPB","2026-12-30","sample.xls")[0].target).toBe(15.106);
    expect(()=>parseSob([...grid,grid[1]],"BID","2026-12-30","sample.xls")).toThrow(/repeated/);
    expect(()=>parseSob([grid[0],["MP","TVPN","-1","35","40","40","5"]],"BID","2026-12-30","sample.xls")).toThrow();
  });
  it("commits a batch atomically, preserves revisions, rejects non-admin writes",()=>{
    const rows=parseSob(grid,"BID","2026-12-30","sample.xls"),state=initial();
    expect(()=>runCns(state,{op:"sob",version:state.version,snapshots:rows},{...rights,role:"Operations"},now)).toThrow("Access denied");
    const saved=runCns(state,{op:"sob",version:state.version,snapshots:rows},rights,now);
    expect(saved.changes).toHaveLength(2);expect(saved.log.inserted).toBe(2);
    expect(saved.changes.every(c=>c.entity==="dispatch")).toBe(true);
    const duplicate=runCns(saved.state,{op:"sob",version:saved.state.version,snapshots:rows},rights,now);
    expect(duplicate.log.duplicate).toBe(2);expect(duplicate.changes).toHaveLength(0);
    const changed={...rows[0],sobPercent:2.2},next=runCns(saved.state,{op:"sob",version:saved.state.version,snapshots:[changed]},rights,now);
    const values=Object.values(next.state.work||{}).filter((v):v is Snapshot=>v.kind==="sob");
    expect(values).toHaveLength(3);expect(latestSob(values,"2026-12","2026-12-30").find(v=>v.group==="TVPN")?.sobPercent).toBe(2.2);
    expect(sobRevisions(values).map(v=>v.snapshot.sobPercent)).toContain(1.7);
    expect(sameSob(rows[0],changed)).toBe(false);
  });
  it("uses historical aggregate only without group snapshots, preserves FY quarters",()=>{
    const [row]=parseHistoricalSob([["MONTH","ORIGIN","REQUIRED","ACHIEVEMENTS","ATTAINMENT"],["2026-04","BID","57","115","203%"]],"history.csv");
    expect(row).toMatchObject({scope:"origin",group:"ALL",reportedAttainment:203});expect(row.sobPercent).toBeUndefined();
    expect(quarter("2026-04-01")).toBe("FY 2026–27 · Q1");expect(quarter("2027-01-01")).toBe("FY 2026–27 · Q4");
    const v={...row,id:"a",actor:"admin",at:"",version:1,approved:true,kind:"sob" as const};
    expect(latestSob([v,{...v,id:"b",group:"GUJ",scope:"group"}],"2026-04","2026-04-30").map(v=>v.group)).toEqual(["GUJ"]);
  });
});
