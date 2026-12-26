import { defineConfig } from "vitest/config";

// Local-pilot fixtures provision their own temporary databases. Do not let a
// Pages build's hosted runtime environment change the meaning of these tests.
export default defineConfig({
  test: {
    include: ["**/*.test.{ts,tsx}"],
    env: { NEXT_PUBLIC_AUTH_MODE: "local" },
  },
});
