import type { NextConfig } from "next";

// El navegador habla con /api-asset (mismo origen) y Next lo reenvía a la API de Asset: así no hace falta CORS en la API
// y la dirección real vive solo en el servidor (ASSET_API_URL, p. ej. http://localhost:3000/v1).
const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    const destino = process.env.ASSET_API_URL ?? "http://localhost:3000/v1";
    return [{ source: "/api-asset/:path*", destination: `${destino}/:path*` }];
  },
};

export default nextConfig;
