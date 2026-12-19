import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Smaller client bundles for icon and date imports.
    optimizePackageImports: ["lucide-react", "date-fns", "date-fns-tz"],
  },
  async redirects() {
    // The inbox moved to US spelling; old links (notifications, bookmarks) still work.
    return [
      { source: "/enquiries", destination: "/inquiries", permanent: true },
      { source: "/enquiries/:path*", destination: "/inquiries/:path*", permanent: true },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Client links carry a secret token: never send it onward or let it be cached.
      { source: "/portal/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
};

export default nextConfig;
