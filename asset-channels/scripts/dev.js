// yarn dev: espera el túnel SSH a la base (lo abre la API: `yarn tunel` en api/, o start-dev.ps1) y levanta el servicio
// con recarga. Usa el mismo túnel que la API (SSH_PUERTO_LOCAL de api/.env, 15432 por defecto).
const { spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const path = require('path');

const raiz = path.join(__dirname, '..');
const leerEnv = (archivo) => {
  const env = {};
  if (!fs.existsSync(archivo)) return env;
  for (const l of fs.readFileSync(archivo, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l);
    if (m) env[m[1]] = m[2];
  }
  return env;
};
if (!fs.existsSync(path.join(raiz, '.env'))) {
  console.error('[channels] falta asset-channels/.env (copia .env.example y complétalo)');
  process.exit(1);
}
const puerto = Number(leerEnv(path.join(raiz, '..', 'api', '.env')).SSH_PUERTO_LOCAL || 15432);

const abierto = () =>
  new Promise((listo) => {
    const s = net.connect(puerto, '127.0.0.1');
    s.once('connect', () => (s.destroy(), listo(true)));
    s.once('error', () => listo(false));
  });

// --esperar-publica: espera a que `yarn publica` (ngrok) deje la dirección pública en el .env (archivo .publica-lista)
const esperarPublica = async () => {
  if (!process.argv.includes('--esperar-publica')) return;
  const marca = path.join(raiz, '.publica-lista');
  if (!fs.existsSync(marca)) console.log('[channels] esperando la dirección pública de ngrok...');
  for (let i = 0; i < 120 && !fs.existsSync(marca); i++) await new Promise((r) => setTimeout(r, 500));
  if (!fs.existsSync(marca)) console.warn('[channels] ngrok no dejó la dirección en 60 s: sigo con URL_PUBLICA tal como está en .env');
};

(async () => {
  await esperarPublica();
  let listo = await abierto();
  if (!listo) console.log(`[channels] esperando el túnel a la base en localhost:${puerto}...`);
  for (let i = 0; i < 120 && !listo; i++) {
    await new Promise((r) => setTimeout(r, 500));
    listo = await abierto();
  }
  if (!listo) {
    console.error('[channels] el túnel no se abrió en 60 segundos. Ábrelo con `yarn tunel` en api/ o con start-dev.ps1.');
    process.exit(1);
  }
  const nest = path.join(raiz, 'node_modules', '@nestjs', 'cli', 'bin', 'nest.js');
  const hijo = spawn(process.execPath, [nest, 'start', '--watch'], { cwd: raiz, stdio: 'inherit' });
  const salir = () => (hijo.kill(), process.exit(0));
  process.on('SIGINT', salir);
  process.on('SIGTERM', salir);
  hijo.on('exit', (c) => process.exit(c ?? 0));
})();
