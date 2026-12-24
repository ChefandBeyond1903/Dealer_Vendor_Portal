import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Room for a 10 MB spec sheet plus the other form fields.
  experimental: { serverActions: { bodySizeLimit: "11mb" } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
