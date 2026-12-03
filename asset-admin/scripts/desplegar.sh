#!/usr/bin/env bash
# Despliega asset-admin (panel de soporte) en la Linode, en Docker (/home/asset), desde Git Bash:
#   bash asset-admin/scripts/desplegar.sh
# Sube el código (sin .env, node_modules ni .next), construye la imagen EN el servidor y reemplaza el contenedor.
# Escucha solo en 127.0.0.1:4572; desde internet se llega con nginx (admin-asset.portalfirma.cl, ver scripts/nginx).
set -euo pipefail

SERVIDOR="${ASSET_SERVIDOR:-root@172.233.16.21}"
CLAVE="${ASSET_CLAVE_SSH:-$HOME/.ssh/id_ed25519}"
DESTINO=/home/asset
SSH=(ssh -o IdentitiesOnly=yes -i "$CLAVE" -o BatchMode=yes "$SERVIDOR")

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$RAIZ"

echo "› subiendo el código a $SERVIDOR:$DESTINO"
tar -czf - docker-compose.yml \
  asset-admin/Dockerfile asset-admin/.dockerignore asset-admin/package.json asset-admin/yarn.lock \
  asset-admin/next.config.ts asset-admin/tsconfig.json asset-admin/next-env.d.ts asset-admin/eslint.config.mjs \
  $(cd asset-admin && ls postcss.config.* 2>/dev/null | sed 's#^#asset-admin/#') \
  asset-admin/src asset-admin/public \
  | "${SSH[@]}" "mkdir -p $DESTINO/asset-admin && rm -rf $DESTINO/asset-admin/src $DESTINO/asset-admin/public && tar -xzf - --no-same-owner -C $DESTINO"

"${SSH[@]}" bash -s <<FIN
set -euo pipefail
cd $DESTINO

echo "› construyendo la imagen"
docker image tag asset/admin:latest asset/admin:anterior 2>/dev/null || true
docker compose build admin < /dev/null

echo "› reemplazando el contenedor"
docker compose up -d admin < /dev/null

echo "› esperando que quede sano"
for i in \$(seq 1 30); do
  estado=\$(docker inspect -f '{{.State.Health.Status}}' asset-admin 2>/dev/null || echo nada)
  [ "\$estado" = healthy ] && break
  sleep 3
done
if [ "\$estado" != healthy ]; then
  echo "✗ asset-admin no quedó sano (\$estado). Últimas líneas:"; docker logs --tail 40 asset-admin
  if docker image inspect asset/admin:anterior >/dev/null 2>&1; then
    echo "› volviendo a la imagen anterior"
    docker image tag asset/admin:anterior asset/admin:latest
    docker compose up -d --no-build admin < /dev/null
  fi
  exit 1
fi
docker image prune -f >/dev/null
echo "✓ asset-admin desplegado (127.0.0.1:4572)"
FIN
