import {join} from "node:path";
import {existsSync} from "node:fs";
import {deliverOutlook} from "../lib/cns-outlook.ts";

const path=join(process.cwd(),"data","access","accounts.sqlite");
if(!existsSync(path))throw new Error("Local CNS database not found. Run from the project directory.");
const result=await deliverOutlook(path);
console.log(new Date().toISOString(),result??"No automatic submission required.");
