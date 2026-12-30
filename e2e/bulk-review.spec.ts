import {expect,test} from "@playwright/test";
import {runCns} from "../lib/cns-command";
import {initial} from "../lib/cns-model";

test("the CNS workspace approves one mismatch field across two trips",async({page})=>{
  test.setTimeout(90000);
  const now=Date.parse("2026-06-03T04:30Z");
  await page.clock.setFixedTime(now);
  const rights={role:"Admin",actor:"admin@example.test",create:false,update:false};
  const user={email:rights.actor,role:rights.role,expires:now+300000};
  const trips=["00123","00124"];
  const dispatch=runCns(initial(),{op:"commit",version:0,source:"IMP-01",file:"synthetic",
    rows:trips.map((trip,i)=>({line:i+2,fields:{trip,vehicle:"XX01",load:"0007",vin:"V"+(i+1),
      invoice:"01-Jun-2026",destination:"Dealer",dealer:"Sample",city:"Example",tripFreight:"1234.56"}}))
  },rights,now).state;
  let state=runCns(dispatch,{op:"commit",version:dispatch.version,source:"IMP-06",file:"synthetic",
    rows:trips.map((trip,i)=>({line:i+2,fields:{trip,consignee:"Sample Limited",address:"Example Region",
      consignor:"MARUTI SUZUKI INDIA LIMITED (NF)",bill:"Bill Prepared",code:"1068",branch:"CBBN",
      cns:"00000"+(i+3),quantity:"1",created:"02-Jun-2026",invoice:"2026-06-01",vehicle:"XX01"}}))
  },rights,now).state;
  await page.route("**/api/**",route=>{
    if(route.request().url().endsWith("/session"))return route.fulfill({json:{user,localLogin:true,setup:false}});
    const cmd=route.request().postDataJSON();
    if(cmd.op==="approveMismatchField")state=runCns(state,cmd,rights,now).state;
    return route.fulfill({json:{state,rights}});
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Mismatch Report",exact:true}).click();
  await page.getByRole("button",{name:"Bulk approve field"}).click();
  const dialog=page.getByRole("dialog",{name:"Bulk approve mismatch field"});
  await dialog.getByRole("combobox",{name:"Mismatch field"}).selectOption({label:"Consignee Name Mismatch"});
  await dialog.getByText("2 records",{exact:true}).click();
  for(const trip of trips)await expect(dialog).toContainText(trip);
  await dialog.getByRole("checkbox",{name:"Approve Sample as Sample Limited"}).check();
  const approve=dialog.getByRole("button",{name:"Approve 2 differences"});
  await expect(approve).toBeDisabled();
  await dialog.getByRole("textbox",{name:"Approval reason"}).fill("Verified equivalent company names");
  await page.setViewportSize({width:390,height:844});
  await expect.poll(()=>dialog.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  await approve.click();
  await expect(dialog).toBeHidden();
  const report=page.getByRole("table",{name:"CNS mismatches"});
  await expect(report).not.toContainText("Consignee Name Mismatch");
  await expect(report.getByText("Consignee Address Mismatch",{exact:true})).toHaveCount(2);
  expect(state.logs[0]).toMatchObject({updated:2,matched:0,unmatched:2});
});
