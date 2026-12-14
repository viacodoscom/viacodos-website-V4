import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), display-capture=(self), geolocation=()",
  },
];

const nextConfig: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ["lucide-react"],
    middlewareClientMaxBodySize: "100mb",
  },
  images: {
    unoptimized: true,
  },
  webpack(config) {
    if (config.output) {
      // Prevent false ChunkLoadError timeouts during cold Webpack dev compilation on Windows
      config.output.chunkLoadTimeout = 120000;
    }
    return config;
  },
  async redirects() {
    return [
      { source: "/legal/terms-and-conditions.html", destination: "/legal/terms-and-conditions", permanent: true },
      { source: "/legal/staff-augmentation-docs.html", destination: "/legal/staff-augmentation-docs", permanent: true },
      { source: "/legal/sla.html", destination: "/legal/sla", permanent: true },
      { source: "/legal/acceptable-use.html", destination: "/legal/acceptable-use", permanent: true },
      { source: "/legal/dpa.html", destination: "/legal/dpa", permanent: true },
      { source: "/legal/privacy-policy-2.html", destination: "/legal/privacy-policy", permanent: true },
      { source: "/legal/refund-policy.html", destination: "/legal/refund-policy", permanent: true },
      { source: "/services/cloud-devops.html", destination: "/services/cloud-devops", permanent: true },
      { source: "/services/erp-development.html", destination: "/services/erp-development", permanent: true },
      { source: "/industries/healthcare.html", destination: "/industries/healthcare", permanent: true },
      { source: "/industries/financial-services.html", destination: "/industries/financial-services", permanent: true },
      { source: "/industries/it-sector.html", destination: "/industries/it-sector", permanent: true },
      { source: "/industries/retail-ecommerce.html", destination: "/industries/retail-ecommerce", permanent: true },
      { source: "/portfolio/index.html", destination: "/portfolio", permanent: true },
    ];
  },
  async rewrites() {
    const backendUrl = (process.env.BACKEND_API_URL || "").trim().replace(/\/+$/, "");
    if (!backendUrl) {
      return [];
    }
    return {
      beforeFiles: [],
      afterFiles: [],
      fallback: [
        {
          source: "/api/:path*",
          destination: `${backendUrl}/api/:path*`,
        },
      ],
    };
  },
  async headers() {
    return [
      {
        source: "/assets/(.*)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ],
      },
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
