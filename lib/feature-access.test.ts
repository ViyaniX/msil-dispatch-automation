import {describe,expect,it} from "vitest";
import {accessFingerprint,canExport,canReconcile,legacyFeatures,noFeatures,permitsOperation,validAccessFlags} from "./feature-access";
import {canEdit,canImport,runCns,type Rights} from "./cns-command";
import {initial} from "./cns-model";
import {sameRights} from "./cns-paged-read";
const off:Rights={role:"Operations",actor:"operator",create:false,update:false,features:noFeatures};
describe("per-user feature switches",()=>{
  it("preserves historical operations defaults and Admin access",()=>{
    const old={role:"Operations",actor:"operator",create:false,update:true};
    expect(canEdit(old)).toBe(true);expect(canReconcile(old)).toBe(true);expect(canExport(old)).toBe(true);
    const admin={...off,role:"Admin"};expect(canEdit(admin)).toBe(true);expect(canReconcile(admin)).toBe(true);expect(canExport(admin)).toBe(true);
  });
  it("validates complete booleans only and invalidates cached rights",()=>{
    expect(validAccessFlags({create:false,update:false,...legacyFeatures})).toBe(true);
    expect(validAccessFlags({...noFeatures,create:false,update:"true"})).toBe(false);
    expect(validAccessFlags({...noFeatures,create:false,update:false,role:"Admin"})).toBe(false);
    expect(validAccessFlags({create:false,update:false})).toBe(false);
    const on={...off,features:{...noFeatures,exportReports:true}};
    expect(sameRights(off,on)).toBe(false);expect(accessFingerprint(off)).not.toBe(accessFingerprint(on));
  });
  it("denies direct commands regardless of request-supplied role or feature flags",()=>{
    for(const op of ["manual","note","dispatchCns","export","verify","preview","commit"]){
      const command={op,version:0,source:"IMP-06" as const,file:"sample",role:"Admin",features:legacyFeatures};
      expect(()=>runCns(initial(),command,off,Date.now())).toThrow("Access denied.");
    }
    const on={...off,features:{...noFeatures,exportReports:true}};
    expect(runCns(initial(),{op:"export",version:0,file:"sample"},on,Date.now()).log.source).toBe("export");
    expect(canEdit(on)).toBe(false);
    expect(canImport({...off,create:true},"IMP-01")).toBe(true);
    expect(canImport({...off,update:true},"IMP-06")).toBe(false);
    const erpOnly={...off,features:{...noFeatures,reconcileErp:true}};
    expect(canReconcile(erpOnly)).toBe(true);expect(canImport(erpOnly,"IMP-06")).toBe(true);
    expect(canImport(erpOnly,"IMP-01")).toBe(false);expect(canEdit(erpOnly)).toBe(false);expect(canExport(erpOnly)).toBe(false);
    for(const op of ["preview","commit","verify"])expect(permitsOperation(erpOnly,op,"IMP-06")).toBe(true);
    expect(canReconcile({...off,features:undefined})).toBe(false);
    expect(permitsOperation({...off,update:true,features:{...noFeatures,reconcileErp:true}},"verify")).toBe(true);
  });
});
