// yarn test: corre las pruebas sin red (*unit*.js). yarn test:e2e: también la completa (necesita Docker).
// Se detiene en el primero que falle.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const todas = process.argv.includes('--e2e');
const pruebas = fs
  .readdirSync(__dirname)
  .filter((f) => f.endsWith('.js') && f !== 'correr.js' && (todas || f.includes('unit')))
  .sort()
  .reverse();
for (const p of pruebas) {
  console.log(`\n▶ ${p}`);
  execFileSync(process.execPath, [path.join(__dirname, p)], { stdio: 'inherit' });
}
console.log(`\n${pruebas.length} archivo(s) de pruebas: todo bien`);
