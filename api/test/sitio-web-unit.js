// API del sitio web: qué propiedades salen, filtros, orden, ficha pública, dominios y documentación (sin red ni base).
// Requiere compilar antes (dist/).
const { operacionesVisibles, normalizarDominio, origenPermitido, hashLlave } = require('../dist/sitio-web/sitio-web');
const { resumenWeb, detalleWeb, filtrar, similares, filtrosEsquema } = require('../dist/sitio-web/publico');
const { especificacion, paginaDocs } = require('../dist/sitio-web/docs');
const ok = (v, m) => { if (!v) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };

// ---- qué operaciones salen
const base = { venta: true, arriendo: true, estadoVenta: null, estadoArriendo: null, portales: {} };
ok(operacionesVisibles(base, false).length === 0, 'sin marcar y sin «publicar todo»: no sale');
ok(operacionesVisibles(base, true).join() === 'venta,arriendo', '«publicar todo»: salen las dos operaciones');
ok(operacionesVisibles({ ...base, portales: { web: { venta: { status: 'publicada' } } } }, false).join() === 'venta', 'marcada a mano en venta: sale solo venta');
ok(operacionesVisibles({ ...base, portales: { web: { arriendo: { status: 'retirada' } } } }, true).join() === 'venta', 'retirada del sitio: no sale aunque esté «publicar todo»');
ok(operacionesVisibles({ ...base, estadoVenta: 'vendida' }, true).join() === 'arriendo', 'vendida: no sale en venta');
ok(operacionesVisibles({ ...base, venta: false, estadoArriendo: 'arrendada' }, true).length === 0, 'arrendada y sin venta: no sale');

// ---- dominios
ok(normalizarDominio('https://www.MiCorredora.cl/propiedades?x=1') === 'www.micorredora.cl', 'la URL completa queda en el host');
ok(normalizarDominio('*.micorredora.cl') === '*.micorredora.cl', 'comodín de subdominios');
ok(normalizarDominio('localhost:3000') === 'localhost', 'localhost sin puerto');
ok(normalizarDominio('no es dominio') === null, 'texto inválido → null');
ok(origenPermitido('https://www.micorredora.cl', ['www.micorredora.cl']), 'origen exacto permitido');
ok(origenPermitido('http://localhost:5173', ['localhost']), 'localhost con cualquier puerto');
ok(origenPermitido('https://a.micorredora.cl', ['*.micorredora.cl']) && origenPermitido('https://micorredora.cl', ['*.micorredora.cl']), 'el comodín cubre subdominios y el dominio');
ok(!origenPermitido('https://micorredora.cl.evil.com', ['micorredora.cl']), 'un dominio que solo empieza igual no pasa');
ok(!origenPermitido('https://evilmicorredora.cl', ['*.micorredora.cl']), 'el comodín no acepta otro dominio que termina igual');
ok(!origenPermitido(undefined, ['micorredora.cl']), 'sin origen no pasa');
ok(hashLlave('pk_live_x').length === 64, 'la llave se guarda como hash SHA-256');

// ---- propiedades de prueba
let n = 0;
const prop = (o) => ({
  id: 'id' + ++n, codigo: 'PF-' + (7000 + n), titulo: 'Depto', tituloPortal: null, tipo: 'departamento',
  venta: true, arriendo: false, precioVenta: '5000', monedaVenta: 'UF', precioArriendo: null, monedaArriendo: null,
  estadoVenta: null, estadoArriendo: null, direccion: 'Av. Siempre Viva 742', unidad: 'Depto 5', comuna: 'Ñuñoa', region: 'Metropolitana',
  lat: -33.45, lng: -70.6, supUtil: '60', supTotal: '65', dormitorios: 2, banos: 1, estacionamientos: 1, bodegas: 0, amoblado: false,
  gastosComunes: '90000', descripcion: 'Linda', ficha: { piscina: true, anio: 2015, propietarioNombre: 'NO', notas: 'x', remate: true },
  portales: {}, busqueda: 'pf-7001 depto nunoa', notasInternas: 'secreto', rol: '123-4', creadoEn: new Date(2026, 0, n), actualizadoEn: new Date(),
  fotos: [{ url: 'https://r2/a.jpg' }, { url: 'http://inseguro/b.jpg' }],
  captador: { id: 'u1', nombre: 'Ana', email: 'ana@x.cl', telefono: '+56911112222', activo: true },
  operacionesWeb: ['venta'], ...o,
});
const a = prop({});
const b = prop({ comuna: 'Providencia', precioVenta: '9000', dormitorios: 3, busqueda: 'pf-7002 depto providencia', portales: { web: { venta: { status: 'publicada', destacado: true } } } });
const c = prop({ comuna: 'Las Condes', tipo: 'casa', venta: false, arriendo: true, precioVenta: null, monedaVenta: null, precioArriendo: '1200000', monedaArriendo: 'CLP', operacionesWeb: ['arriendo'], supUtil: '140', captador: { id: 'u2', nombre: 'Luis', email: 'l@x.cl', telefono: null, activo: false } });
const d = prop({ precioVenta: '7000', comuna: 'Ñuñoa' });
const todas = [a, b, c, d];

const r = resumenWeb(a);
ok(r.codigo === a.codigo && r.operaciones[0].precio === 5000 && r.operaciones[0].moneda === 'UF', 'resumen: código y precio con moneda');
ok(r.direccion === 'Av. Siempre Viva 742' && r.ubicacion.lat === -33.45, 'resumen: dirección exacta y ubicación');
ok(r.portada === 'https://r2/a.jpg' && r.cantidadFotos === 1, 'solo fotos https');
ok(!('notasInternas' in r) && !('rol' in r) && !('ficha' in r) && !('busqueda' in r), 'no salen notas internas, ROL, ficha ni búsqueda');
const det = detalleWeb(a, { nombre: 'Corredora', email: 'c@x.cl', telefono: '22', whatsapp: '' });
const ids = det.caracteristicas.map((x) => x.id);
ok(ids.includes('piscina') && ids.includes('anio'), 'ficha: salen piscina y año');
ok(!ids.includes('propietarioNombre') && !ids.includes('notas') && !ids.includes('remate'), 'ficha: no salen datos del propietario ni campos internos');
ok(det.contacto.email === 'ana@x.cl', 'contacto: el corredor que captó');
ok(detalleWeb(c, { nombre: 'Corredora', email: 'c@x.cl' }).contacto.email === 'c@x.cl', 'captador inactivo: contacto general de la corredora');
ok(resumenWeb(c).corredorId === null, 'captador inactivo: sin corredorId');

const f = (q) => filtrar(todas, filtrosEsquema.parse(q));
ok(f({}).length === 4, 'sin filtros: todas');
ok(f({ operacion: 'arriendo' }).map((x) => x.id).join() === c.id, 'filtro operación');
ok(f({ comuna: 'nunoa,PROVIDENCIA' }).length === 3, 'comunas sin tildes ni mayúsculas');
ok(f({ tipo: 'casa' }).length === 1, 'filtro tipo');
ok(f({ dormitorios: '3' }).length === 1, 'dormitorios mínimo');
ok(f({ moneda: 'UF', precioMax: '7000' }).length === 2, 'precio máximo en UF');
let error = ''; try { f({ precioMin: '1' }); } catch (e) { error = e.message; }
ok(/moneda/.test(error), 'precio sin moneda: error claro');
ok(f({ destacadas: 'true' }).map((x) => x.id).join() === b.id, 'solo destacadas');
ok(f({ q: 'Providencia' }).length === 1, 'texto libre');
ok(f({ superficieMin: '100' }).map((x) => x.id).join() === c.id, 'superficie mínima');
ok(f({ orden: 'precio_asc', moneda: 'UF' }).map((x) => x.id).join() === [a, d, b].map((x) => x.id).join(), 'orden por precio ascendente');
ok(f({ orden: 'recientes' })[0].id === d.id, 'orden: más recientes primero');
ok(f({ corredor: '00000000-0000-4000-8000-000000000000' }).length === 0, 'filtro por corredor');
ok(similares(todas, a).map((x) => x.id)[0] === d.id, 'similares: misma comuna y precio cercano primero');
ok(!similares(todas, a).some((x) => x.id === c.id), 'similares: no mezcla otro tipo u operación');
ok(filtrosEsquema.safeParse({ porPagina: '500' }).success === false, 'máximo 50 por página');

// ---- documentación
const e = especificacion('https://api.test/v1');
ok(e.openapi === '3.1.0' && e.servers[0].url === 'https://api.test/v1/publico', 'OpenAPI con la dirección base');
ok(['/propiedades', '/propiedades/{codigo}', '/filtros', '/contacto', '/corredora'].every((k) => e.paths[k]), 'OpenAPI con los endpoints');
const html = paginaDocs('https://api.test/v1');
ok(html.startsWith('<!DOCTYPE html>') && !/<script/i.test(html) && html.includes('X-Api-Key'), 'página de documentación sin scripts');
console.log('\nsitio-web-unit: todo bien');
