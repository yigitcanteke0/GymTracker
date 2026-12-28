import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Ekranlar tek statik kabuktan açılır, hangisinin çizileceğine tarayıcı karar verir
  async rewrites() {
    return [
      "/program",
      "/history",
      "/exercises",
      "/progress",
      "/profile",
      "/workout/:id",
    ].map((source) => ({ source, destination: "/" }));
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
