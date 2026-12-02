# Asset Admin

App web de soporte de Portalfirma: ver las corredoras de Asset, sus usuarios y lo que conversan y hacen con el Agente
(en la app y por WhatsApp), para resolverles problemas. Solo lectura.

Next.js (App Router) + TypeScript + Tailwind + Zustand + Axios, con la estructura por capas de la guía
(page → functional → hook → zustand → service → API).

## Cómo correrlo

```
yarn install
cp .env.example .env.local      # ASSET_API_URL = la API de Asset (desarrollo: http://localhost:3000/v1)
yarn dev                        # http://localhost:3020
```

El navegador llama a `/api-asset/*` y Next lo reenvía a `ASSET_API_URL` (next.config.ts): la API no necesita CORS.

## Quién entra

Se entra con una cuenta de Asset cuyo correo esté en `PLATAFORMA_REVISORES` de la API (los mismos que revisan las reglas
notariales). Las rutas son `/v1/soporte/*` (api/src/soporte/soporte.ts de PortalFirma-Asset); cada lectura de conversaciones
queda en el log del servidor con quién leyó qué.

## Pantallas

- `/` Corredoras · `/usuarios?c=` Usuarios de una corredora · `/usuario?u=` Conversaciones en la app, WhatsApp (por asistente)
  y Acciones del Agente.
