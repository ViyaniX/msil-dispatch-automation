import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  globalIgnores(["private-data/**", ".next/**", "out/**", "test-results/**", "node_modules/**", "next-env.d.ts"]),
]);
