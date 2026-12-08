import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  distDir: process.env.VENDAME_E2E ? ".next-e2e" : ".next",
};
export default config;
