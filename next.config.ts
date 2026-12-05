import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@libsql/client", "pngjs", "pdf-lib"],
};

export default nextConfig;
