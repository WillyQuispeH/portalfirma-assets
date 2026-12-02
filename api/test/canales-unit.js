// Eventos de asset-channels → Leads: lectura del formulario de Lead Ads y textos (sin red ni base). Requiere compilar antes (dist/).
const { camposLead, textoFormulario, convMeta } = require('../dist/canales/procesar');
const ok = (v, m) => { if (!v) throw new Error('FALLÓ: ' + m); console.log('  ✔ ' + m); };

const a = camposLead({ full_name: 'Ana Pérez', phone_number: '+56 9 1111 2233', email: 'ANA@X.CL' });
ok(a.nombre === 'Ana Pérez' && a.telefono === '+56 9 1111 2233' && a.email === 'ana@x.cl', 'lee nombre, teléfono y correo (correo en minúsculas)');
const b = camposLead({ first_name: 'Pedro', last_name: 'Soto', 'número_de_teléfono': '987654321', correo_electronico: 'p@x.cl' });
ok(b.nombre === 'Pedro Soto' && b.telefono === '987654321' && b.email === 'p@x.cl', 'nombre y apellido separados; campos en español');
const c = camposLead(null);
ok(c.nombre === '' && c.telefono === '' && c.email === '', 'sin campos no falla');

const t = textoFormulario({ anuncio: 'Depto Ñuñoa', campana: 'Arriendos', campos: { b: '2', a: '1' }, respuestas: [{ campo: 'que_busca', valor: 'Depto 2D' }, { campo: 'presupuesto', valor: '' }, { campo: 'comuna', valor: 'Ñuñoa' }] });
ok(t === '📋 Formulario de Facebook (anuncio «Depto Ñuñoa», campaña «Arriendos»)\n• que busca: Depto 2D\n• comuna: Ñuñoa', 'el mensaje del formulario va en el orden de las preguntas y sin respuestas vacías');
ok(textoFormulario({ campos: { full_name: 'Ana' } }) === '📋 Formulario de Facebook\n• full name: Ana', 'sin la lista en orden usa «campos»');
ok(convMeta('instagram', 'IG1', 'IGSID') === 'meta:instagram:IG1:IGSID', 'la persona en una cuenta de Meta tiene su clave de conversación');
console.log('\ncanales-unit: todo bien');
