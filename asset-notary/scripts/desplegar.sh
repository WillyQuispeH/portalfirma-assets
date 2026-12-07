#!/usr/bin/env bash
# Despliega asset-notary (página de la revisión notarial) en la Linode, en Docker (/home/asset), desde Git Bash:
#   bash asset-notary/scripts/desplegar.sh
# Sube el código (sin .env, node_modules ni .next), construye la imagen EN el servidor y reemplaza el contenedor.
# Escucha solo en 127.0.0.1:4573; desde internet se llega con nginx (notary-asset.portalfirma.cl, ver scripts/nginx).
set -euo pipefail

SERVIDOR="${ASSET_SERVIDOR:-root@172.233.16.21}"
CLAVE="${ASSET_CLAVE_SSH:-$HOME/.ssh/id_ed25519}"
DESTINO=/home/asset
SSH=(ssh -o IdentitiesOnly=yes -i "$CLAVE" -o BatchMode=yes "$SERVIDOR")

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$RAIZ"

echo "› subiendo el código a $SERVIDOR:$DESTINO"
tar -czf - docker-compose.yml \
  asset-notary/Dockerfile asset-notary/.dockerignore asset-notary/package.json asset-notary/yarn.lock \
  asset-notary/next.config.ts asset-notary/tsconfig.json asset-notary/next-env.d.ts asset-notary/eslint.config.mjs \
  $(cd asset-notary && ls postcss.config.* 2>/dev/null | sed 's#^#asset-notary/#') \
  asset-notary/src asset-notary/public \
  | "${SSH[@]}" "mkdir -p $DESTINO/asset-notary && rm -rf $DESTINO/asset-notary/src $DESTINO/asset-notary/public && tar -xzf - --no-same-owner -C $DESTINO"

"${SSH[@]}" bash -s <<FIN
set -euo pipefail
cd $DESTINO

echo "› construyendo la imagen"
docker image tag asset/notary:latest asset/notary:anterior 2>/dev/null || true
docker compose build notary < /dev/null

echo "› reemplazando el contenedor"
docker compose up -d notary < /dev/null

echo "› esperando que quede sano"
for i in \$(seq 1 30); do
  estado=\$(docker inspect -f '{{.State.Health.Status}}' asset-notary 2>/dev/null || echo nada)
  [ "\$estado" = healthy ] && break
  sleep 3
done
if [ "\$estado" != healthy ]; then
  echo "✗ asset-notary no quedó sano (\$estado). Últimas líneas:"; docker logs --tail 40 asset-notary
  if docker image inspect asset/notary:anterior >/dev/null 2>&1; then
    echo "› volviendo a la imagen anterior"
    docker image tag asset/notary:anterior asset/notary:latest
    docker compose up -d --no-build notary < /dev/null
  fi
  exit 1
fi
docker image prune -f >/dev/null
echo "✓ asset-notary desplegado (127.0.0.1:4573)"
FIN
