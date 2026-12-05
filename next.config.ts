import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";
import pkg from "./package.json";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Scripts and styles need 'unsafe-inline' because Next.js writes inline bootstrap scripts and the theme script runs before paint.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Admin and profile API answers carry private data: never cache them.
      { source: "/api/owner/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      { source: "/api/profile/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
  env: { NEXT_PUBLIC_APP_VERSION: pkg.version },
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default withNextIntl(nextConfig);
