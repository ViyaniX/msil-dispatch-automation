import {describe,expect,it} from "vitest";
import {initial,type Evidence,type Job} from "./cns-model";
import {dispatchColumns,monthlyRegister,monthlyDispatchSheets} from "./monthly-register";
import {monthlyHeaders} from "./dispatch-history";
import {runCns,type Command} from "./cns-command";

const now=Date.parse("2026-12-31T00:00:00Z");
const admin={role:"Admin",actor:"admin",create:true,update:true};
const sample=(source:Evidence["source"]="IMP-01"):Evidence=>({source,file:"synthetic.csv",line:2,at:"",fields:{trip:"0001",vin:"VIN01",invoice:"2026-04-01",dealer:"Synthetic",group:"GUJ"},raw:{headers:["Trip No","VIN Number","Invoice Date","Dealer Name","DUIC NO","Custom field","CNS Number","ERP Customer Code"],values:["0001","VIN01","01-Apr-2026","Synthetic","","actual","SECRET","123"]}});
describe("monthly-only dispatch register",()=>{
  it("keeps full monthly columns, extra imported fields and source values but excludes unrelated evidence and CNS",()=>{
    const s=initial();s.rows={one:sample(),two:sample("IMP-02"),freight:sample("IMP-03"),erp:sample("IMP-06")};
    s.jobs.one={active:true,cns:"DO NOT DISPLAY",dispatch:"2026-09-01"} as Job;
    const cols=dispatchColumns(s),rows=monthlyRegister(s,cols);
    expect(cols.slice(0,22).map(c=>c.label)).toEqual(monthlyHeaders);
    expect(cols.map(c=>c.label)).toContain("Custom field");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({month:"2026-04",dispatch:"",values:{TRIPNO:"0001",CUSTOMFIELD:"actual"}});
    expect(JSON.stringify(rows)).not.toMatch(/DO NOT DISPLAY|SECRET|ERPCUSTOMERCODE/);
    const sheets=monthlyDispatchSheets(rows,cols);
    expect(sheets.map(s=>s.name)).toEqual(["Primary","Secondary"]);
    expect(sheets[0].rows[0][5]).toBe("0001");
    expect(sheets.every(sh=>sh.rows.every(r=>r.length===sh.header.length))).toBe(true);
    expect(JSON.stringify(sheets)).not.toMatch(/CNS|ERP/);
  });
  it("fills only blank monthly report fields, preserving raw payload, normalized fields, jobs and all other records",()=>{
    const s=initial();s.rows.one=sample();s.rows.two=sample("IMP-02");
    s.jobs.one={active:true,cns:"KEEP"} as Job;
    const cmd:Command={op:"dispatchFill",version:0,reason:"Verified monthly report",dispatchFill:{key:"one",values:[{key:"DUICNO",value:"00009"},{key:"INVOICENO",value:"00007"}]}};
    const result=runCns(s,cmd,admin,now);
    expect(result.changes.map(c=>[c.entity,c.key])).toEqual([["source","one"]]);
    expect(result.state.jobs).toEqual(s.jobs);
    expect(result.state.rows.two).toEqual(s.rows.two);
    expect(result.state.rows.one.fields).toEqual(s.rows.one.fields);
    expect(result.state.rows.one.raw).toEqual(s.rows.one.raw);
    expect(monthlyRegister(result.state)[0].values.DUICNO).toBe("00009");
    expect(()=>runCns(result.state,{...cmd,version:1},admin,now)).toThrow(/missing/);
    expect(()=>runCns(s,cmd,{...admin,role:"Operations",update:false},now)).toThrow(/denied/);
    for(const key of ["TRIPNO","CNSNUMBER","ERPCUSTOMERCODE","UNKNOWN","SNO"]){
      expect(()=>runCns(s,{...cmd,dispatchFill:{key:"one",values:[{key,value:"changed"}]}},admin,now)).toThrow(/missing/);
    }
    expect(()=>runCns({...s,version:1},cmd,admin,now)).toThrow(/changed/);
    s.rows.one.fields.invoice="2026-12-01";
    expect(monthlyRegister(runCns(s,cmd,admin,now).state)[0].values.DUICNO).toBe("00009");
  });
  it("preserves historical counts and deduplicates current complete trip and VIN identities by movement",()=>{
    const s=initial();const a=sample(),b=sample();b.fields.invoice="2026-12-01";
    s.rows={old1:a,old2:a,new1:b,new2:b,secondary:{...b,source:"IMP-02"}};
    expect(monthlyRegister(s).map(r=>r.key)).toEqual(["old1","old2","new1","secondary"]);
  });
  it("preserves duplicate source headers and skips deleted rows",()=>{
    const s=initial();const e=sample();e.raw={headers:["Route","Route","CNS No"],values:["A","B","X"]};
    s.rows.one=e;s.rows.two={...sample(),meta:{removed:true} as Evidence["meta"]};
    const cols=dispatchColumns(s),rows=monthlyRegister(s,cols);
    expect(cols.find(c=>c.key==="ROUTE#2")?.label).toBe("Route (2)");
    expect(rows[0].values["ROUTE#2"]).toBe("B");expect(rows).toHaveLength(1);
  });
  it("reuses repeated header layouts without sharing row values or changing header order",()=>{
    const s=initial();
    const a=sample(),b=sample("IMP-02"),c=sample();
    a.raw={headers:["Route","Route","Custom field","CNS Number"],values:["A","B","first","hidden1"]};
    b.raw={headers:["Route","Route","Custom field","CNS Number"],values:["C","D","second","hidden2"]};
    c.raw={headers:["Custom field","New column"],values:["third","additional"]};
    s.rows={a,b,c};
    const cols=dispatchColumns(s),entries=monthlyRegister(s,cols);
    expect(entries.map(r=>[r.values.ROUTE,r.values["ROUTE#2"],r.values.CUSTOMFIELD])).toEqual([["A","B","first"],["C","D","second"],[undefined,undefined,"third"]]);
    expect(cols.filter(c=>["ROUTE","ROUTE#2","CUSTOMFIELD","NEWCOLUMN"].includes(c.key)).map(c=>c.key)).toEqual(["ROUTE","ROUTE#2","CUSTOMFIELD","NEWCOLUMN"]);
    expect(JSON.stringify(entries)).not.toMatch(/hidden1|hidden2/);
  });
});
