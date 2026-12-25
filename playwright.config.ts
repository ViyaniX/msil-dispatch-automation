import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testIgnore: process.env.TLI_CF_TEST==="1" ? /(?:access|cns)\.spec\.ts/ : /cloudflare\.spec\.ts/,
  workers: 1,
  use: { baseURL: "http://127.0.0.1:4183", channel: process.env.PW_CHANNEL || "chrome" },
  webServer: { command: "python -m http.server 4183 --bind 127.0.0.1 --directory out", url: "http://127.0.0.1:4183" },
});
