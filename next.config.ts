import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  webpack: (config, { isServer }) => {
    if (!isServer && config.optimization) {
      // Workaround for Next.js 15 ClientReferenceManifestPlugin dropping ConcatenatedModules assigned ID 0
      config.optimization.concatenateModules = false;
    }
    return config;
  },
};

export default nextConfig;
