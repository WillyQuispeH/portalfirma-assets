import type { NextConfig } from "next";

// asset-notary: la página que abre la notaría con el link de una revisión notarial (notary-asset.portalfirma.cl/<token>).
// El navegador habla con /api-asset (mismo origen) y Next lo reenvía a la API de Asset (/v1/notary/...): sin CORS y la
// dirección real vive solo en el servidor (ASSET_API_URL). Solo se reenvían las rutas de la notaría.
const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  experimental: {
    // subir un Word o PDF de hasta 20 MB va en base64 (~27 MB) y Adobe tarda unos segundos en convertirlo
    proxyClientMaxBodySize: "30mb",
    proxyTimeout: 150_000,
  },
  turbopack: {
    // pdf.js pide «canvas» (solo Node): en el navegador no se usa
    resolveAlias: { canvas: "./src/lib/vacio.ts" },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    const destino = process.env.ASSET_API_URL ?? "http://localhost:3000/v1";
    return [{ source: "/api-asset/notary/:path*", destination: `${destino}/notary/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default nextConfig;
