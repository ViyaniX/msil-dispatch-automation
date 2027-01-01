import {expect,test} from "@playwright/test";
import {initial,type Evidence} from "../lib/cns-model";

test("six CNS sections remain accessible and retired sections do not request data",async({page})=>{
  const rights={role:"Admin",actor:"test",create:true,update:true};
  const state=initial();
  const evidence:Evidence={source:"IMP-01",file:"synthetic.csv",line:2,at:"",fields:{trip:"0001",vin:"VIN0001",invoice:"2026-04-01",group:"GUJ",dealer:"Synthetic"}};
  state.rows={a:evidence};
  const user={username:"admin",email:"admin@example.test",role:"Admin",expires:Date.now()+3600000};
  const calls:string[]=[];
  await page.route("**/api/**",route=>{
    const req=route.request(),path=req.url().split("/").pop(),body=req.postDataJSON()||{};
    if(path==="session")return route.fulfill({json:{user,setup:false,localLogin:true}});
    if(body.op)calls.push(body.op);
    if(body.op==="recordedActivity"||body.op==="creationActivity")return route.fulfill({json:[]});
    if(body.op==="outlookRead")return route.fulfill({json:{}});
    return route.fulfill({json:{state,rights}});
  });
  await page.setViewportSize({width:1440,height:900});await page.goto("/");
  await expect(page.getByText("Workspace verified",{exact:true})).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.getByText("Offline · reconnect before saving",{exact:true})).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByText("Workspace verified",{exact:true})).toBeVisible();
  const navigation=page.getByRole("navigation",{name:"Main navigation"});
  const pages=["CNS Productivity Dashboard","CNS Created Data Update","Mismatch Report","Reports & Export","CNS Email Reporting","CNS Data Import"];
  await expect(navigation.getByRole("group",{name:"CNS Management"}).getByRole("button")).toHaveCount(6);
  for(const name of pages){
    await navigation.getByRole("button",{name,exact:true}).click();
    await expect(page.getByRole("heading",{name,level:1,exact:true})).toBeVisible();
    await expect(page.getByText("Paste CNS entries from Excel",{exact:true})).toHaveCount(0);
    await expect(page.getByLabel("Excel CNS entries")).toHaveCount(0);
    for(const redundant of ["Select a count to view records","Choose a field to review it; no automatic approval is performed.","One file can cover multiple months.","Report date and new CNS count are appended automatically."]){
      await expect(page.getByText(redundant,{exact:false})).toHaveCount(0);
    }
    if(name==="CNS Created Data Update"){
      const movements=page.getByRole("group",{name:"CNS movement"});
      await expect(movements.getByRole("button")).toHaveCount(4);
      for(const movement of await movements.getByRole("button").all()){
        await movement.click();
        await expect(page.getByText("Paste CNS entries from Excel",{exact:true})).toHaveCount(0);
        await expect(page.getByRole("button",{name:/Save All Edited Records/})).toBeVisible();
      }
    }
  }
  await expect(page.getByLabel("Import source").getByRole("option")).toHaveCount(6);
  await expect(page.getByLabel("Import source").getByRole("option",{name:/SOB/})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Go to Dispatch"})).toHaveCount(0);
  await expect(page.getByText("Historical operational reconciliation",{exact:true})).toHaveCount(0);
  expect(calls.filter(op=>["sobRead","sob","dispatchFill","dispatchArchive"].includes(op))).toEqual([]);
});
