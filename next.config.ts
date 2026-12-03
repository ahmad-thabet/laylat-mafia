import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";
import pkg from "./package.json";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: pkg.version },
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default withNextIntl(nextConfig);
