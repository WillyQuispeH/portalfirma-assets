#!/usr/bin/env bash
# Despliega asset-channels en la Linode, en Docker (/home/asset), desde Git Bash en el equipo de desarrollo:
#   bash asset-channels/scripts/desplegar.sh
# Igual que api/scripts/desplegar.sh: sube el código (sin .env, node_modules, dist ni pruebas), construye la imagen EN el
# servidor, aplica las migraciones del esquema channels y reemplaza el contenedor. Si no queda sano, vuelve a la anterior.
# Las variables salen de asset-channels/.env.production y en el servidor quedan como /home/asset/asset-channels/.env.
# Escucha solo en 127.0.0.1:4571; desde internet se llega con nginx (channels-asset.portalfirma.cl, ver scripts/nginx).
set -euo pipefail

SERVIDOR="${ASSET_SERVIDOR:-root@172.233.16.21}"
CLAVE="${ASSET_CLAVE_SSH:-$HOME/.ssh/id_ed25519}"
DESTINO=/home/asset
SSH=(ssh -o IdentitiesOnly=yes -i "$CLAVE" -o BatchMode=yes "$SERVIDOR")

RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$RAIZ"

echo "› subiendo el código a $SERVIDOR:$DESTINO"
tar -czf - docker-compose.yml \
  asset-channels/Dockerfile asset-channels/.dockerignore asset-channels/package.json asset-channels/yarn.lock \
  asset-channels/tsconfig.json asset-channels/tsconfig.build.json asset-channels/nest-cli.json \
  asset-channels/src asset-channels/prisma \
  | "${SSH[@]}" "mkdir -p $DESTINO/asset-channels && rm -rf $DESTINO/asset-channels/src $DESTINO/asset-channels/prisma && tar -xzf - --no-same-owner -C $DESTINO"

echo "› variables: asset-channels/.env.production → $DESTINO/asset-channels/.env"
"${SSH[@]}" "umask 077 && cat > $DESTINO/asset-channels/.env && chmod 600 $DESTINO/asset-channels/.env" < asset-channels/.env.production

"${SSH[@]}" bash -s <<FIN
set -euo pipefail
cd $DESTINO

echo "› construyendo la imagen"
docker image tag asset/channels:latest asset/channels:anterior 2>/dev/null || true
docker compose build channels channels-migrar < /dev/null

echo "› migraciones (esquema channels)"
docker compose run --rm -T channels-migrar < /dev/null

echo "› reemplazando el contenedor"
docker compose up -d channels < /dev/null

echo "› esperando que quede sano"
for i in \$(seq 1 30); do
  estado=\$(docker inspect -f '{{.State.Health.Status}}' asset-channels 2>/dev/null || echo nada)
  [ "\$estado" = healthy ] && break
  sleep 3
done
if [ "\$estado" != healthy ]; then
  echo "✗ asset-channels no quedó sano (\$estado). Últimas líneas:"; docker logs --tail 40 asset-channels
  if docker image inspect asset/channels:anterior >/dev/null 2>&1; then
    echo "› volviendo a la imagen anterior"
    docker image tag asset/channels:anterior asset/channels:latest
    docker compose up -d --no-build channels < /dev/null
  fi
  exit 1
fi
docker image prune -f >/dev/null
echo "✓ asset-channels desplegado: \$(curl -s http://127.0.0.1:4571/v1/salud)"
FIN
