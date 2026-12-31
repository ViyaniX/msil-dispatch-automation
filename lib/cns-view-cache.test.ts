import {describe,expect,it} from "vitest";
import {initial,type Job} from "./cns-model";
import {values} from "./cns-reports";
import {primaryPodDates} from "./cns-engine";
import {workspaceDateSuggestions,workspaceIndex,workspaceSearch} from "./cns-view-cache";
const job:Job={
  active:true,trip:"000123",code:"1068",concern:"Primary",origin:"BID",kind:"Dealer",tvp:"",customer:"",consignor:"",
  consignee:"",address:"",load:"L1",vehicle:"TRUCK",quantity:1,dealer:"Synthetic",city:"",group:"",primary:"",secondary:"",
  invoice:"2026-12-01",dispatch:"2026-12-01",amount:null,freightSource:"",pod:"",eligible:"",deadline:"",cns:"",created:"",
  time:"",updated:"",by:"",remarks:"",bill:"",leg:"",provisional:false,issues:[],status:"Freight Pending",erp:"",erpError:"",secondLoad:"",secondVehicle:""
};
describe("workspace derived-view cache",()=>{
  it("matches existing reporting values and reuses indexes within the same immutable revision",()=>{
    const s={...initial(),jobs:{a:job,hidden:{...job,active:false}}};
    const a=workspaceIndex(s,false),b=workspaceIndex(s,true);
    expect(a.size).toBe(1);
    expect(a.get(job)).toEqual(values(job,s.settings));
    expect(b.get(job)).toEqual(values(job,s.settings,0,primaryPodDates(s)));
    expect(workspaceIndex(s,false)).toBe(a);
    expect(workspaceIndex(s,true)).toBe(b);
    expect(workspaceSearch(a)).toBe(workspaceSearch(a));
    expect(workspaceSearch(a).get(job)).toContain("000123");
    const changedJob={...job,trip:"000124"};
    const next={...s,version:1,jobs:{a:changedJob}};
    expect(workspaceIndex(next,false)).not.toBe(a);
    expect(workspaceSearch(workspaceIndex(next,false)).get(changedJob)).toContain("000124");
    expect(workspaceSearch(a).get(job)).toContain("000123");
  });
  it("reuses date suggestions only with the same evidence map",()=>{
    const s=initial();
    expect(workspaceDateSuggestions(s)(job)).toBe("2026-12-01");
    expect(workspaceDateSuggestions({...s,version:1})).toBe(workspaceDateSuggestions(s));
    expect(workspaceDateSuggestions({...s,rows:{}})).not.toBe(workspaceDateSuggestions(s));
  });
});
