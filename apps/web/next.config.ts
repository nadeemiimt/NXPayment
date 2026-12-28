import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets a phone on the shop's network open the site while it runs with `npm run dev:up`.
  allowedDevOrigins: ["127.0.0.1", "192.168.*.*", "10.*.*.*"],
  // Addresses of the older separate settings pages.
  redirects: async () =>
    ["/merchant/tokens", "/merchant/auto-confirm"].map((source) => ({
      source,
      destination: "/merchant/onboarding#auto-confirm",
      permanent: false,
    })),
};

export default nextConfig;
