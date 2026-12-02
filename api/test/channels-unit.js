// La API acepta los eventos que firma asset-channels (y nada más). Requiere compilar antes la API (dist/) y asset-channels.
const path = require('path');
const { eventoChannelsValido } = require('../dist/canales/channels');
const { firmarEvento } = require(path.join(__dirname, '..', '..', 'asset-channels', 'dist', 'comun', 'firmas'));
const ok = (v, m) => { if (!v) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };

const secreto = 'secreto-eventos-0123456789-0123456789-xx';
const cuerpo = JSON.stringify({ id: '3f2b6a1e-1111-4111-8111-111111111111', corredoraId: '3f2b6a1e-2222-4222-8222-222222222222', tipo: 'mensaje.recibido', datos: { texto: 'Hola ñandú' } });
ok(eventoChannelsValido(Buffer.from(cuerpo), firmarEvento(cuerpo, secreto), secreto), 'acepta un evento firmado por asset-channels (con tildes y ñ)');
ok(!eventoChannelsValido(Buffer.from(cuerpo + ' '), firmarEvento(cuerpo, secreto), secreto), 'rechaza un cuerpo cambiado');
ok(!eventoChannelsValido(Buffer.from(cuerpo), firmarEvento(cuerpo, 'otro-secreto-0123456789-0123456789-xx'), secreto), 'rechaza otro secreto');
ok(!eventoChannelsValido(Buffer.from(cuerpo), firmarEvento(cuerpo, secreto, Math.floor(Date.now() / 1000) - 600), secreto), 'rechaza una firma de hace 10 minutos');
ok(!eventoChannelsValido(Buffer.from(cuerpo), undefined, secreto) && !eventoChannelsValido(Buffer.from(cuerpo), firmarEvento(cuerpo, secreto), ''), 'sin firma o sin secreto, nada');
console.log('\nchannels-unit: todo bien');
