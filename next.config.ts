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
  ...(local ? {
    async headers() {
      return [{ source:"/:path*", headers:[
        {key:"Content-Security-Policy",value:"frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'"},
        {key:"X-Frame-Options",value:"DENY"},
        {key:"X-Content-Type-Options",value:"nosniff"},
        {key:"Referrer-Policy",value:"no-referrer"},
        {key:"Permissions-Policy",value:"camera=(), microphone=(), geolocation=(), payment=()"},
      ] }];
    },
  } : { output: "export", pageExtensions: ["tsx"] }),
  env: { NEXT_PUBLIC_BUILD_COMMIT: /^[a-f0-9]{7,40}$/i.test(process.env.CF_PAGES_COMMIT_SHA || process.env.NEXT_PUBLIC_BUILD_COMMIT || "")
    ? (process.env.CF_PAGES_COMMIT_SHA || process.env.NEXT_PUBLIC_BUILD_COMMIT)! : "unverified" },
  poweredByHeader: false,
  devIndicators: false,
};

export default nextConfig;

