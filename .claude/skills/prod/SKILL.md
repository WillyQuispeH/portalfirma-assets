---
name: prod
description: Lleva a producción los servicios de PortalFirma Asset (api, asset-channels, asset-admin en la Linode con sus desplegar.sh; desktop con versión + tag vX.Y.Z que arma los instaladores). Compila, confirma, hace commit/tag/push, despliega y verifica. Usar cuando el usuario escriba /prod o pida publicar/desplegar Asset.
disable-model-invocation: true
---

# PROD · PortalFirma Asset

Repo: `https://github.com/WillyQuispeH/portalfirma-assets` (rama de trabajo actual, hoy `migracion-react-y-api`; aquí se hace commit directo, sin PR).
Shell: la herramienta Bash es Git Bash (los `desplegar.sh` son bash). Servidor: Linode `root@172.233.16.21`, Docker en `/home/asset`, clave `~/.ssh/id_ed25519`.

Producción tiene corredoras y usuarios reales: no leer ni tocar datos de `asset_prod` fuera de lo que hagan las migraciones, no contactar usuarios, no cambiar nginx/PostgreSQL/UFW salvo con los scripts de abajo.

## Selección de servicios

1. Si el usuario nombró servicios → usar **solo esos**.
2. Si no → detectar por `git status --porcelain` (carpeta de primer nivel) y por commits aún no desplegados que el usuario mencione.
3. Mapear con la tabla. Carpetas sin mapeo (`docs`, `.cursor`, PDFs sueltos, etc.) quedan fuera y se avisan.
4. Si la lista queda vacía, detenerse.

## Mapa carpeta → cómo se publica

| Carpeta | Cómo se publica | Puerto / dominio | Variables de prod |
|---|---|---|---|
| `api` | `bash api/scripts/desplegar.sh` (sube código, build en el servidor, `prisma migrate deploy`, reemplaza contenedor, vuelve atrás si no queda sano) | 127.0.0.1:4570 · `api-asset.portalfirma.cl` (y `asset.matchoncard.cl`) | `api/.env.production` → `/home/asset/api/.env` |
| `asset-channels` | `bash asset-channels/scripts/desplegar.sh` (igual, migra el esquema `channels`) | 127.0.0.1:4571 · `channels-asset.portalfirma.cl` | `asset-channels/.env.production` → `/home/asset/asset-channels/.env` |
| `asset-admin` | `bash asset-admin/scripts/desplegar.sh` (Next standalone; `ASSET_API_URL` se fija al construir) | 127.0.0.1:4572 · `admin-asset.portalfirma.cl` | sin .env (los valores van en el Dockerfile) |
| `desktop` | subir `version` en `desktop/package.json`, commit, tag `vX.Y.Z`, push del tag → GitHub Actions (`.github/workflows/instaladores.yml`) publica en `WillyQuispeH/portalfirma-asset-release` | — | `.env` locales no van al instalador |

Dominio nuevo (solo la primera vez, cuando el DNS A ya apunta a 172.233.16.21):
`ASSET_DOMINIO=<dominio> ASSET_CONF=<carpeta>/scripts/nginx/<dominio>.conf bash api/scripts/dominio-nuevo.sh` (comprueba DNS, saca certificado, instala nginx; si falla, se retira solo).

## Pasos

1. **Confirmar alcance**
   - Listar qué se publica, en qué orden y la versión nueva del desktop si aplica.
   - Si hay migraciones nuevas (`api/prisma/migrations`, `asset-channels/prisma/migrations` con fecha posterior al último despliegue), nombrarlas: se aplican en `asset_prod`.
   - Pedir confirmación explícita antes de desplegar o empujar el tag. Sin confirmación, solo compilar y revisar.

2. **Preflight**
   - Existen `api/.env.production` y/o `asset-channels/.env.production` según corresponda. Comparar sus claves con `api/.env` / `asset-channels/.env` (y con `src/config/env.ts`): listar variables que existen en dev y faltan en prod. No mostrar valores.
   - `ssh -o BatchMode=yes -i ~/.ssh/id_ed25519 root@172.233.16.21 true` responde.
   - Desktop: la versión nueva es mayor que la del último tag (`git tag --sort=-v:refname | head -1`).

3. **Compilar en local** (corregir la causa real si falla, sin `as any` ni `@ts-ignore`; máx. 3 intentos, si no, detenerse)
   - `api`: `npx tsc --noEmit -p .` (y las pruebas unitarias tocadas, p. ej. `TS_NODE_TRANSPILE_ONLY=1 node -r ts-node/register test/<x>-unit.ts`).
   - `asset-channels`: `npx tsc --noEmit -p .`
   - `asset-admin`: `ASSET_API_URL=http://127.0.0.1:4570/v1 NEXT_PUBLIC_API_URL=/api-asset npx next build`
   - `desktop`: `npx tsc --noEmit` y `npx vite build`.

4. **Commit** (uno solo, en la rama actual)
   - `git add` solo de archivos de las carpetas seleccionadas (+ `docker-compose.yml`, `.github/` si cambiaron). **Nunca** `.env*`, PDFs de prueba, `.cursor/`, `docs/meta-revision/videos/`.
   - Mensaje en español. Con desktop: `Versión X.Y.Z: <resumen>` (como los commits anteriores).
   - Changelog: si existen `CHANGELOG.md`/`VERSION.md` en la raíz, leer en el momento `C:\Users\HP\.claude\skills\changelog\SKILL.md` y seguirla para estas carpetas (incluirlos en el mismo commit). Si no existen, preguntar si se crean; no crearlos sin confirmación.
   - Terminar el mensaje con la línea de coautoría que indique el sistema.

5. **Push**
   - `git push origin <rama>`. Desktop: `git tag vX.Y.Z` y `git push origin vX.Y.Z` (dispara los instaladores).

6. **Desplegar** (orden: `api` → `asset-channels` → `asset-admin` → tag del desktop)
   - La API va primero: el desktop nuevo y channels dependen de sus rutas.
   - Correr cada `desplegar.sh` con timeout largo (10 min). Si uno falla, detenerse: el script ya volvió a la imagen anterior; mostrar sus últimas líneas.
   - Si el sistema bloquea el comando, no buscar rodeos: entregar al usuario los comandos exactos para correrlos con `! <comando>`.

7. **Verificar**
   - `curl -s https://api-asset.portalfirma.cl/v1/salud`
   - channels/admin: si su dominio ya existe, `curl -s https://channels-asset.portalfirma.cl/v1/salud` y `curl -sI https://admin-asset.portalfirma.cl/`; si no, `ssh … "curl -s http://127.0.0.1:4571/v1/salud"` / `4572`.
   - Desktop: recordar revisar la ejecución en GitHub Actions (no hay `gh`).

8. **Memoria**
   - Anotar en la memoria del proyecto qué se publicó (commit, tag, servicios, migraciones) y lo que quedó pendiente.

## Respuesta final

- Servicios publicados y resultado de cada `desplegar.sh` (o comandos entregados si se bloqueó).
- Commit (hash, mensaje), rama, tag del desktop.
- Migraciones aplicadas en `asset_prod`.
- Variables nuevas que faltan en `.env.production` (solo nombres).
- Resultado de las verificaciones de salud.
- Lo que quedó fuera (carpetas sin mapeo, archivos excluidos del commit).
