import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Uploaded photos never leave the browser; nothing here proxies images.
  images: { unoptimized: true },
};

export default nextConfig;
