import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export const hosted = process.env.NEXT_PUBLIC_AUTH_MODE === "supabase";
export async function api<T>(url: string, body?: FormData | object): Promise<T> {
  if (hosted) {
    const { hostedRequest } = await import("./hosted");
    return await hostedRequest(url,body) as T;
  }
  const response = await fetch("/api/" + url, body ? {
    method: "POST",
    ...(body instanceof FormData ? { body, headers: { "X-TLI-Request":"1" } } : {
      headers: { "Content-Type": "application/json", "X-TLI-Request":"1" }, body: JSON.stringify(body),
    }),
  } : { cache: "no-store" });
  if(response.status===413)throw new Error("The upload exceeds the server limit. Split by complete trips and preview each part.");
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("Local data service unavailable. Start the project with npm run dev or START.bat.");
  }
  const data = await response.json();
  if (response.status === 401 && url !== "session") window.dispatchEvent(new Event("tli-expired"));
  if (!response.ok) throw new Error(data.error || "Request failed. Please try again.");
  return data;
}
export function message(e: unknown) {
  return e instanceof Error ? e.message : "Request failed. Please try again.";
}
export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-label={title} onCancel={close} onClick={e => {
    if (e.target === e.currentTarget) close();
  }}>
    <div className="dialog-content">
      <div className="between"><h2>{title}</h2><button type="button" className="icon" aria-label="Close" onClick={close}><X size={18}/></button></div>
      {children}
    </div>
  </dialog>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
