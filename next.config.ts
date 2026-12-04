import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the workspace root to this project. There is another package-lock.json
  // in the parent folder (PROYECTO OVERALL), which made Turbopack pick the parent
  // as root and fail to resolve packages like tailwindcss.
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
