import {expect,it} from "vitest";
import {fiscalAchievement} from "./fiscal-achievement";
import type {Snapshot} from "./monthly";

const april:Snapshot={kind:"sob",id:"a",cluster:"BID",group:"A",from:"2026-04-01",to:"2026-04-30",
  asOf:"2026-04-30",target:100,actual:300,approved:true,version:2,file:"test",actor:"test",at:""};
const may={...april,id:"b",from:"2026-05-01",to:"2026-05-31",asOf:"2026-05-31",target:200,actual:1087};
const day="2026-06-30";
it("weights completed months and ignores old revisions, drafts and the current month",()=>{
  const entries=[april,may,{...april,version:1,actual:5},{...may,approved:false,version:3,actual:0},
    {...may,from:"2026-06-01",to:day,asOf:day}];
  expect(fiscalAchievement(entries,day,day).attainment?.toFixed(2)).toBe("462.33");
});
it("includes March in a closed FY and uses the matching cumulative snapshot once",()=>{
  const end="2027-03-31";
  const full={...april,to:end,asOf:end,actual:130};
  expect(fiscalAchievement([april,may,full],end,"2027-04-01").attainment).toBe(130);
});
it("keeps missing months, April before close and zero targets distinct from zero achievement",()=>{
  expect(fiscalAchievement([may],day,day).attainment).toBeNull();
  expect(fiscalAchievement([april],april.to,april.to).attainment).toBeNull();
  expect(fiscalAchievement([{...april,target:0}],april.to,day).attainment).toBeNull();
  expect(fiscalAchievement([{...april,actual:0}],april.to,day).attainment).toBe(0);
});
