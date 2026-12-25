// Server only. Never put provider credentials into public Next environment variables.
export type Sms = {
  send(phone: string): Promise<string>;
  verify(sid: string, code: string): Promise<boolean>;
};

export function twilio(): Sms | undefined {
  const account = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const service = process.env.TWILIO_VERIFY_SERVICE_SID;
  if (!account || !token || !service || !/^AC[0-9a-f]{32}$/i.test(account) || !/^VA[0-9a-f]{32}$/i.test(service)) return;
  const headers = { Authorization: "Basic " + Buffer.from(account + ":" + token).toString("base64") };
  async function post(path: string, params: Record<string,string>) {
    const res = await fetch("https://verify.twilio.com/v2/Services/" + service + "/" + path, {
      method:"POST", headers, body:new URLSearchParams(params), signal:AbortSignal.timeout(8000),
      cache:"no-store", redirect:"error",
    });
    if (path === "VerificationCheck" && (res.status === 404 || res.status === 400)) return {};
    if (!res.ok) throw new Error("SMS service unavailable");
    return await res.json();
  }
  return {
    async send(phone) {
      const result = await post("Verifications",{To:phone,Channel:"sms"});
      if (result.status !== "pending" || !/^VE[0-9a-f]{32}$/i.test(result.sid) || result.to !== phone) {
        throw new Error("SMS could not be sent");
      }
      return result.sid;
    },
    async verify(sid,code) {
      const result = await post("VerificationCheck",{VerificationSid:sid,Code:code});
      return result.status === "approved" && result.sid === sid;
    },
  };
}
