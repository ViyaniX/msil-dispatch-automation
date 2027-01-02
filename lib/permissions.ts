export const roles = ["Admin", "Operations", "Billing", "Management", "Accounting"] as const;
export type Role = typeof roles[number];
export type User = { email: string; role: Role; username?:string; expires: number; accessKey?:string };
export type Session = { user: User | null; setup: boolean; localLogin?:boolean; smsReady?:boolean; notice?:string };
export type Account = { email: string; role: Role; username?:string; phone?: string | null; state: "Needs password" | "Needs mobile" | "Active" | "Disabled" };
export function normalizePhone(value:string) {
  const digits = value.replace(/[\s()-]/g,"");
  return /^\d{10}$/.test(digits) ? "+91"+digits : digits;
}
