import {test,expect} from "@playwright/test";
import {initial} from "../lib/cns-model";

test("phone navigation, CNS reporting and import controls fit at 360, 390 and 768 pixels",async({page})=>{
  test.setTimeout(90000);
  const errors:string[]=[];page.on("pageerror", e=>errors.push(e.message));
  const rights={role:"Admin",actor:"synthetic-mobile",create:true,update:true};
  const user={username:"admin",email:"admin@example.test",role:"Admin",expires:Date.now()+3600000};
  await page.route("**/api/**",route=>{
    const request=route.request(),path=request.url().split("/").pop(),body=request.postDataJSON()||{};
    if(path==="session")return route.fulfill({json:{user,setup:false,localLogin:true}});
    if(body.op==="recordedActivity"||body.op==="creationActivity")return route.fulfill({json:[]});
    if(body.op==="outlookRead")return route.fulfill({json:{enabled:false,ready:true,cloudQueue:true,autoReady:true,sender:"sender@example.test",to:"billing@example.test",cc:"",subject:"CNS report",version:0,status:"No pending mail"}});
    return route.fulfill({json:{state:{...initial(),work:{}},rights}});
  });
  for(const width of [360,390,768]){
    await page.setViewportSize({width,height:850});
    await page.goto("/");
    await expect(page.getByRole("heading",{name:"CNS Productivity Dashboard"})).toBeVisible();
    const widthCheck=async()=>expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    const navigate=async(name:string)=>{
      await page.getByRole("button",{name:width<=740?"Open CNS menu":"Open navigation",exact:true}).click({timeout:10000});
      await page.getByRole("dialog",{name:"Workspace navigation"}).getByRole("button",{name,exact:true}).click();
    };
    await widthCheck();
    await navigate("CNS Created Data Update");
    await expect(page.getByRole("heading",{name:"CNS Created Data Update",level:1})).toBeVisible();
    await expect(page.getByText("Paste CNS entries from Excel",{exact:true})).toHaveCount(0);
    await expect(page.getByLabel("Excel CNS entries")).toHaveCount(0);
    await expect(page.getByRole("button",{name:/Save All Edited Records/})).toBeVisible();
    await widthCheck();
    await navigate("CNS Email Reporting");
    await expect(page.getByRole("heading",{name:/Outlook email setup/})).toBeVisible();
    await expect(page.getByRole("button",{name:"Save Outlook settings"})).toBeVisible();
    await expect(page.getByRole("button",{name:"Send Mail Now"})).toBeVisible();
    await widthCheck();
    await navigate("CNS Data Import");
    await page.getByLabel("Select report").setInputFiles({name:"synthetic.csv",mimeType:"text/csv",buffer:Buffer.from("Trip No,VIN Number,Load No,Regn No,Invoice Date,Dealer Name,Destination City,Exclusive Group,TRIP FREIGHT\nTEST001,VINTEST001,LOAD1,XX01,2026-06-01,Synthetic Dealer,Synthetic City,GUJ,80")});
    await expect(page.getByRole("button",{name:"Preview import"})).toBeVisible();
    await widthCheck();
    expect(errors).toEqual([]);
  }
});

