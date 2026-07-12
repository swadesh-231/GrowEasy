import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Emit a fully static site (./out) so the Express API can serve the UI from
  // the same origin — one service, one deploy. The app is entirely client
  // components + SSE, so nothing needs a Node runtime.
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;
