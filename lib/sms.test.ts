import { afterEach, expect, it, vi } from "vitest";
import { twilio } from "./sms";

afterEach(()=>{
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("sends through Verify and only accepts approval for the requested verification",async()=>{
  vi.stubEnv("TWILIO_ACCOUNT_SID","AC"+"a".repeat(32));
  vi.stubEnv("TWILIO_VERIFY_SERVICE_SID","VA"+"b".repeat(32));
  vi.stubEnv("TWILIO_AUTH_TOKEN","synthetic");
  const sid="VE"+"c".repeat(32);
  const phone="+15555550101";
  const transport=vi.fn().mockResolvedValueOnce(Response.json({sid,to:phone,status:"pending"}))
    .mockResolvedValueOnce(Response.json({sid,status:"pending"}))
    .mockResolvedValueOnce(Response.json({sid:"another",status:"approved"}))
    .mockResolvedValueOnce(Response.json({sid,status:"approved"}))
    .mockResolvedValueOnce(new Response("",{status:404}))
    .mockResolvedValueOnce(new Response("",{status:503}));
  vi.stubGlobal("fetch",transport);
  const sms=twilio()!;
  expect(await sms.send(phone)).toBe(sid);
  expect(transport.mock.calls[0][0]).toMatch(/\/Verifications$/);
  expect(Object.fromEntries(transport.mock.calls[0][1].body)).toEqual({To:phone,Channel:"sms"});
  expect(await sms.verify(sid,"012345")).toBe(false);
  expect(transport.mock.calls[1][0]).toMatch(/\/VerificationCheck$/);
  expect(Object.fromEntries(transport.mock.calls[1][1].body)).toEqual({VerificationSid:sid,Code:"012345"});
  expect(await sms.verify(sid,"012345")).toBe(false);
  expect(await sms.verify(sid,"012345")).toBe(true);
  expect(await sms.verify(sid,"012345")).toBe(false);
  await expect(sms.send(phone)).rejects.toThrow("SMS service unavailable");
});
