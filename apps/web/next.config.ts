import type { NextConfig } from "next";

const api = process.env.API_INTERNAL_URL ?? `http://127.0.0.1:${process.env.API_PORT ?? 3847}`;

const nextConfig: NextConfig = {
  // Pages and API share one address, so the login cookie works and no other origin needs access.
  // `next build` fixes this address into the build.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${api}/api/:path*` }];
  },
  async redirects() {
    return [
      { source: "/merchant/tokens", destination: "/merchant/onboarding#auto-confirm", permanent: false },
      { source: "/merchant/auto-confirm", destination: "/merchant/onboarding#auto-confirm", permanent: false },
      { source: "/merchant/till", destination: "/merchant", permanent: false },
    ];
  },
  allowedDevOrigins: ["127.0.0.1", "localhost", "192.168.*.*", "10.*.*.*"],
};

export default nextConfig;
