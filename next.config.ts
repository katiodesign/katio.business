import type { NextConfig } from "next";
const nextConfig: NextConfig = { poweredByHeader: false, ...(process.env.KATIO_INTEGRATION === "1" ? { distDir: ".next-integration" } : {}), experimental: { serverActions: { bodySizeLimit: "11mb" }, authInterrupts: true } };
export default nextConfig;
