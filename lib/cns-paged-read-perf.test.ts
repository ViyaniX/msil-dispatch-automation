import {describe,expect,it} from "vitest";
import {readHostedRequirements,readHostedWorkspace} from "./cns-paged-read";
const org="10000000-0000-4000-8000-000000000001";
const rights={actor:"10000000-0000-4000-8000-000000000002",role:"Admin",create:true,update:true} as const;
const counts={jobs:9100,rows:15069,work:20};
const size=2500;
function fixture(){
  let version=1, access={...rights,update:true as boolean}, omit=false, total={...counts};
  const calls:string[]=[];
  const rpc=async({section,page_offset=0,expected_version}:{section:"meta"|"jobs"|"rows"|"work";page_offset?:number;expected_version?:number})=>{
    calls.push(section);
    if(section==="meta")return {version,rights:access,logs:[],settings:null,counts:total};
    if(expected_version!==version)throw Error("Wrong version");
    const length=Math.min(size,total[section]-page_offset)-(omit?1:0);
    return {version,data:Object.fromEntries(Array.from({length},(_,i)=>[section+"-"+(page_offset+i),{synthetic:page_offset+i}]))};
  };
  return {rpc,calls,changeVersion:()=>{version++;},changeRights:()=>{access={...access,update:false};},changeCount:()=>{total={...total,jobs:total.jobs+1};},omitPage:()=>{omit=true;}};
}
describe("authenticated workspace warming",()=>{
  it("reuses the exact verified requirement pages and keeps all evidence and work rows",async()=>{
    const f=fixture();
    const requirements=await readHostedRequirements(f.rpc,rights.actor,size);
    expect(f.calls.filter(s=>s==="jobs")).toHaveLength(4);
    f.calls.length=0;
    const warm=await readHostedWorkspace(org,f.rpc,undefined,3,rights.actor,size,requirements);
    expect(f.calls).not.toContain("jobs");
    expect(f.calls).toHaveLength(10);
    expect(warm.state.jobs).toBe(requirements.jobs);
    expect(Object.keys(warm.state.rows)).toHaveLength(counts.rows);
    expect(Object.keys(warm.state.work??{})).toHaveLength(counts.work);
    f.calls.length=0;
    expect(await readHostedWorkspace(org,f.rpc,warm,3,rights.actor,size)).toBe(warm);
    expect(f.calls).toEqual(["meta"]);
    f.calls.length=0;
    expect(await readHostedRequirements(f.rpc,rights.actor,size,requirements)).toBe(requirements);
    expect(f.calls).toEqual(["meta"]);
  });
  it.each(["revision","rights","count"])("does not reuse a projection when %s changes",async(change)=>{
    const f=fixture();
    const requirements=await readHostedRequirements(f.rpc,rights.actor,size);
    if(change==="revision")f.changeVersion();else if(change==="rights")f.changeRights();else f.changeCount();
    f.calls.length=0;
    const workspace=await readHostedWorkspace(org,f.rpc,undefined,3,rights.actor,size,requirements);
    expect(f.calls.filter(s=>s==="jobs")).toHaveLength(4);
    expect(workspace.state.jobs).not.toBe(requirements.jobs);
  });
  it("rejects incorrect caller and incomplete pages",async()=>{
    const f=fixture();
    const requirements=await readHostedRequirements(f.rpc,rights.actor,size);
    await expect(readHostedWorkspace(org,f.rpc,undefined,3,"different-user",size,requirements)).rejects.toThrow("membership changed");
    f.omitPage();
    await expect(readHostedWorkspace(org,f.rpc,undefined,3,rights.actor,size,requirements)).rejects.toThrow("Workspace changed");
  });
});
