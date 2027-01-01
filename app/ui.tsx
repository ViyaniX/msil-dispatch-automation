import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Moon, Sun, X } from "lucide-react";
import {useMotionCue} from "./ui-motion";

export const hosted = process.env.NEXT_PUBLIC_AUTH_MODE === "supabase";
export async function api<T>(url: string, body?: FormData | object): Promise<T> {
  if (hosted) {
    const { hostedRequest } = await import("./hosted");
    return await hostedRequest(url,body) as T;
  }
  const response = await fetch("/api/" + url, {
    mode: "same-origin", credentials: "same-origin", cache: "no-store", redirect: "error",
    ...(body ? {
      method: "POST",
      ...(body instanceof FormData ? { body, headers: { "X-TLI-Request":"1" } } : {
        headers: { "Content-Type": "application/json", "X-TLI-Request":"1" }, body: JSON.stringify(body),
      }),
    } : {}),
  });
  if (response.status === 401 && url !== "session") window.dispatchEvent(new Event("tli-expired"));
  if(response.status===413)throw new Error("The upload exceeds the server limit. Split by complete trips and preview each part.");
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("Local data service unavailable. Start the project with npm run dev or START.bat.");
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed. Please try again.");
  return data;
}
// Preferences are optional, including on devices that restrict browser storage.
export function usePreference(key:string, enabled:string, disabled:string) {
  const [value,setValue]=useState(false);
  useEffect(()=>{
    const id=requestAnimationFrame(()=>{
      try { setValue(localStorage.getItem(key)===enabled); } catch { /* Keep the default. */ }
    });
    return ()=>cancelAnimationFrame(id);
  },[key,enabled]);
  function toggle(){
    setValue(!value);
    try { localStorage.setItem(key,value?disabled:enabled); } catch { /* This view only. */ }
  }
  return [value,toggle] as const;
}
export function ThemeButton({dark,toggle}:{dark:boolean;toggle:()=>void}) {
  const label=dark?"Light mode":"Dark mode";
  return <button type="button" className="icon theme-button" aria-label={label} title={label} onClick={toggle}>
    {dark?<Sun size={19}/>:<Moon size={19}/>}
  </button>;
}
export function message(e: unknown) {
  return e instanceof Error ? e.message : "Request failed. Please try again.";
}
export function Dialog({ title, close, children, size="standard" }: { title: string; close: () => void; children: ReactNode; size?: "compact"|"standard"|"wide" }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useMotionCue(ref,title,"dialog");
  return <dialog ref={ref} className="portal-dialog" data-dialog-size={size} aria-labelledby={titleId}
    onCancel={e=>{e.preventDefault();close();}} onClick={e => {
      if (e.target === e.currentTarget) close();
    }}>
    <div className="dialog-content">
      <div className="dialog-heading"><h2 id={titleId}>{title}</h2><button type="button" className="icon dialog-close" aria-label="Close" onClick={close}><X size={20}/></button></div>
      <div className="dialog-body">{children}</div>
    </div>
  </dialog>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

