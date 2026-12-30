import {afterCnsCommit} from "../lib/cns-outlook.ts";
// Bridge for the existing Flask launcher. Never pass credentials in process arguments.
import { access, smsAccess, sessionSeconds } from "../lib/access.ts";
import { readFileSync } from "node:fs";
const { command, token, input } = JSON.parse(readFileSync(0, "utf8"));
const result = command==="request" || command==="verify" ? await smsAccess(command,input,"python",{previousToken:token}) :
  access(command,token,input,"python");
if(command==="workspace")await afterCnsCommit(result,input);
process.stdout.write(JSON.stringify({ ...result, sessionSeconds }));
