import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // dev server only: lets a phone load the game from this PC's home Wi-Fi
  // address and its Tailscale address (update if the Wi-Fi address changes)
  allowedDevOrigins: ["192.168.1.66", "100.82.217.88"],
};

export default nextConfig;
