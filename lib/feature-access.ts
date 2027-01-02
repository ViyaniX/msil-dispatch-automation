// Account capabilities are action permissions, not separate data visibility scopes.
export const featureKeys=["editCns","reconcileErp","exportReports"] as const;
export type FeatureKey=typeof featureKeys[number];
export type FeatureFlags=Record<FeatureKey,boolean>;
export type AccessFlags=FeatureFlags&{create:boolean;update:boolean};
export type OperatorAccess={member:string;name:string}&AccessFlags;
export type CapabilityRights={role:string;create:boolean;update:boolean;features?:FeatureFlags};
export const legacyFeatures:FeatureFlags={editCns:true,reconcileErp:true,exportReports:true};
export const noFeatures:FeatureFlags={editCns:false,reconcileErp:false,exportReports:false};
export const featureLabels:Record<keyof AccessFlags,string>={
  create:"Import new dispatch and freight records",update:"Update imported records and reprocess sources",
  editCns:"Record CNS numbers, dates and remarks",reconcileErp:"Import ERP Query and run reconciliation",
  exportReports:"Download and print reports"
};
export const accessKeys=["create","update",...featureKeys] as const;
export function validAccessFlags(value:unknown):value is AccessFlags{
  return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===accessKeys.length&&
    accessKeys.every(key=>Object.hasOwn(value,key)&&typeof (value as Record<string,unknown>)[key]==="boolean");
}
export function featureEnabled(rights:CapabilityRights,key:FeatureKey){
  return rights.role==="Admin"||rights.role!=="Operations"||(rights.features===undefined?legacyFeatures[key]:rights.features?.[key]===true);
}
export function accessFingerprint(rights:CapabilityRights){
  return JSON.stringify([rights.role,rights.create,rights.update,...featureKeys.map(key=>featureEnabled(rights,key))]);
}
export function canReconcile(rights:CapabilityRights){
  return rights.role==="Admin"||rights.role==="Operations"&&(rights.features===undefined?rights.update:featureEnabled(rights,"reconcileErp"))||
    ["Billing","Accounting"].includes(rights.role);
}
export function canExport(rights:CapabilityRights){return featureEnabled(rights,"exportReports");}
export function permitsOperation(rights:CapabilityRights,op:string,source?:string){
  if(rights.role!=="Operations")return true;
  if(["manual","note","dispatchCns"].includes(op))return featureEnabled(rights,"editCns");
  if(op==="export")return canExport(rights);
  if(op==="verify"||(["preview","commit"].includes(op)&&source==="IMP-06"))return canReconcile(rights);
  return true; // Existing role and import checks remain authoritative for other operations.
}
