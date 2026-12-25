import type { NextConfig } from "next";

// Next statically embeds public values. Fail before a server key can enter a bundle.
for (const [name, value] of Object.entries(process.env)) {
  if (!name.startsWith("NEXT_PUBLIC_") || !value) continue;
  const jwt = value.split(".");
  if (value.startsWith("sb_secret_") || /SERVICE_ROLE|PRIVATE_KEY|PASSWORD|SECRET/.test(name) ||
    (jwt.length===3 && /"role"\s*:\s*"service_role"/.test(Buffer.from(jwt[1],"base64url").toString()))) {
    throw new Error("Remove the privileged value from " + name + " before building.");
  }
}

// Only local development uses the JSON-backed route.ts handlers.
const local = process.env.NODE_ENV === "development" || process.env.LOCAL_PILOT === "1";
const nextConfig: NextConfig = {
  ...(local ? {} : { output: "export", pageExtensions: ["tsx"] }),
  devIndicators: false,
};

export default nextConfig;
