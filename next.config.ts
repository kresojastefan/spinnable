import type { NextConfig } from "next";

const config: NextConfig = {
  turbopack: { root: __dirname },
  // Tiles show small, cached copies of the photos instead of the full uploads.
  images: { localPatterns: [{ pathname: "/api/models/*/photo" }], formats: ["image/webp"], minimumCacheTTL: 31_536_000 },
};

export default config;
