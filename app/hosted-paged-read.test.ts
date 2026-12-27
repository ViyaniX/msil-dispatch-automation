import {expect,it} from "vitest";
import {readHostedWorkspace} from "./hosted-paged-read";

function fixture(){
  const counts={jobs:9100,rows:15069,work:0};
  const meta={version:257,rights:{role:"Admin",actor:"synthetic",create:false,update:false},logs:[],settings:null,counts};
  return {meta,counts};
}
it("assembles all 9,100 requirements and 15,069 evidence rows without silent limits",async()=>{
  const {meta,counts}=fixture();
  let outstanding=0,max=0;
  const result=await readHostedWorkspace("synthetic",async ({section,page_offset=0,expected_version})=>{
    if(section==="meta")return meta;
    expect(expected_version).toBe(meta.version);
    outstanding++; max=Math.max(max,outstanding);
    await Promise.resolve();
    outstanding--;
    const length=Math.min(counts[section]-page_offset,1000);
    return {version:meta.version,data:Object.fromEntries(Array.from({length},(_,i)=>[String(page_offset+i),{key:page_offset+i}]))};
  });
  expect(Object.keys(result.state.jobs)).toHaveLength(9100);
  expect(Object.keys(result.state.rows)).toHaveLength(15069);
  expect(max).toBeLessThanOrEqual(3);
  expect(result.state.version).toBe(257);
});
it("rejects missing or stale pages rather than presenting partial data",async()=>{
  const {meta}=fixture();
  await expect(readHostedWorkspace("synthetic",async ({section})=>section==="meta"?meta:{version:257,data:{}})).rejects.toThrow("Workspace changed");
  await expect(readHostedWorkspace("synthetic",async ({section})=>section==="meta"?meta:{version:258,data:{}})).rejects.toThrow("Workspace changed");
});
