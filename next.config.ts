import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Local only: pin the workspace root to this project. There is another
  // package-lock.json in the parent folder (PROYECTO OVERALL), which made
  // Turbopack pick the parent as root and fail to resolve tailwindcss.
  // On Vercel (VERCEL=1) the project is the repo root with a single lockfile,
  // so it is left unset — the build there broke (next/font/google) with it set.
  ...(process.env.VERCEL ? {} : { turbopack: { root: path.resolve(__dirname) } }),
};

export default nextConfig;
