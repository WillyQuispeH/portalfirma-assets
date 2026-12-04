// La página de la documentación de la API del sitio web (/v1/publico/docs): barra lateral con las secciones, cada endpoint
// con su explicación a la izquierda y los ejemplos (cURL, JavaScript, PHP) y la respuesta a la derecha. HTML y CSS, sin
// scripts (la API sirve todo con CSP «script-src 'self'»): las pestañas de los ejemplos son radios con CSS.
import type { especificacion } from './docs';

type Spec = ReturnType<typeof especificacion>;
interface Param {
  name: string;
  in?: string;
  description: string;
  schema?: { type?: string | string[]; enum?: unknown[]; default?: unknown; format?: string; maxLength?: number };
}

const esc = (s: unknown) =>
  (typeof s === 'string' ? s : s == null ? '' : JSON.stringify(s)).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
  );

/** colorea un JSON ya escapado: claves, textos, números y literales */
const json = (v: unknown) =>
  esc(JSON.stringify(v, null, 2))
    .replace(/(&quot;[^&]*?&quot;)(\s*:)/g, '<span class="k">$1</span>$2')
    .replace(/(:\s*|\[\s*|,\s*)(&quot;.*?&quot;)/g, '$1<span class="s">$2</span>')
    .replace(/(:\s*)(-?\d+(?:\.\d+)?)/g, '$1<span class="n">$2</span>')
    .replace(/(:\s*)(true|false|null)/g, '$1<span class="l">$2</span>');

const tipo = (p: Param) => {
  const t = p.schema?.type;
  const base = Array.isArray(t) ? t.filter((x) => x !== 'null').join(' | ') : (t ?? 'string');
  return p.schema?.enum ? 'enum' : base;
};

// ---------------------------------------------------------------- ejemplos de respuesta

const PROPIEDAD = {
  codigo: 'PF-7012',
  titulo: 'Departamento luminoso a pasos del metro',
  tipo: 'departamento',
  tipoNombre: 'Departamento',
  operaciones: [{ operacion: 'venta', precio: 8500, moneda: 'UF' }],
  gastosComunes: 120000,
  direccion: 'Av. Providencia 1234',
  unidad: 'Depto 504',
  comuna: 'Providencia',
  region: 'Metropolitana de Santiago',
  ubicacion: { lat: -33.4263, lng: -70.6142 },
  dormitorios: 3,
  banos: 2,
  estacionamientos: 1,
  bodegas: 1,
  superficieUtil: 92,
  superficieTotal: 101,
  amoblado: false,
  destacada: true,
  portada: 'https://pub-asset.r2.dev/c/…/fotos/1.jpg',
  cantidadFotos: 18,
  corredorId: '2f6c…',
  actualizada: '2026-12-04T13:20:00.000Z',
};
const DETALLE = {
  ...PROPIEDAD,
  descripcion: 'Departamento esquina con vista despejada…',
  fotos: ['https://pub-asset.r2.dev/c/…/fotos/1.jpg', '…'],
  caracteristicas: [
    { id: 'piscina', nombre: 'Piscina', valor: true },
    { id: 'anio', nombre: 'Año de construcción', valor: 2015 },
    { id: 'orientacion', nombre: 'Orientación', valor: 'Nororiente' },
  ],
  contacto: {
    nombre: 'Ana Rojas',
    email: 'ana@micorredora.cl',
    telefono: '+56 9 1234 5678',
    whatsapp: '+56 9 1234 5678',
  },
};
const RESUMIDA = {
  codigo: 'PF-7012',
  titulo: '…',
  operaciones: [{ operacion: 'venta', precio: 8500, moneda: 'UF' }],
  '…': '…',
};

interface Endpoint {
  slug: string;
  grupo: string;
  titulo: string;
  metodo: 'GET' | 'POST';
  ruta: string;
  /** la ruta con un ejemplo, para los códigos */
  ejemplo: string;
  respuesta: unknown;
  status?: number;
  cuerpo?: Record<string, unknown>;
  notas?: string;
}

const ENDPOINTS: Endpoint[] = [
  {
    slug: 'listar-propiedades',
    grupo: 'Propiedades',
    titulo: 'Listar propiedades',
    metodo: 'GET',
    ruta: '/propiedades',
    ejemplo: '/propiedades?operacion=venta&comuna=Providencia,%C3%91u%C3%B1oa&orden=precio_asc&moneda=UF',
    respuesta: { datos: [PROPIEDAD], pagina: 1, porPagina: 20, total: 57, paginas: 3 },
    notas:
      'Para filtrar por precio indica la <code>moneda</code>: solo salen las propiedades publicadas en esa moneda.',
  },
  {
    slug: 'obtener-propiedad',
    grupo: 'Propiedades',
    titulo: 'Obtener una propiedad',
    metodo: 'GET',
    ruta: '/propiedades/{codigo}',
    ejemplo: '/propiedades/PF-7012',
    respuesta: DETALLE,
  },
  {
    slug: 'similares',
    grupo: 'Propiedades',
    titulo: 'Propiedades similares',
    metodo: 'GET',
    ruta: '/propiedades/{codigo}/similares',
    ejemplo: '/propiedades/PF-7012/similares',
    respuesta: { datos: [RESUMIDA] },
  },
  {
    slug: 'destacadas',
    grupo: 'Propiedades',
    titulo: 'Destacadas',
    metodo: 'GET',
    ruta: '/destacadas',
    ejemplo: '/destacadas?cantidad=6',
    respuesta: { datos: [RESUMIDA] },
  },
  {
    slug: 'filtros',
    grupo: 'Buscador',
    titulo: 'Opciones del buscador',
    metodo: 'GET',
    ruta: '/filtros',
    ejemplo: '/filtros',
    respuesta: {
      total: 57,
      operaciones: [
        { operacion: 'venta', cantidad: 41 },
        { operacion: 'arriendo', cantidad: 19 },
      ],
      tipos: [{ tipo: 'departamento', nombre: 'Departamento', cantidad: 33 }],
      comunas: [{ comuna: 'Providencia', region: 'Metropolitana de Santiago', cantidad: 12 }],
      regiones: [{ region: 'Metropolitana de Santiago', cantidad: 50 }],
      precios: { venta: { UF: { min: 2900, max: 32000 } }, arriendo: { CLP: { min: 450000, max: 3200000 } } },
      dormitoriosMax: 6,
      banosMax: 5,
    },
  },
  {
    slug: 'corredora',
    grupo: 'Corredora',
    titulo: 'Datos de la corredora',
    metodo: 'GET',
    ruta: '/corredora',
    ejemplo: '/corredora',
    respuesta: {
      nombre: 'Mi Corredora',
      logo: 'https://api-asset.portalfirma.cl/v1/publico/logo/3b98…',
      contacto: {
        nombre: 'Mi Corredora',
        email: 'hola@micorredora.cl',
        telefono: '+56 2 2345 6789',
        whatsapp: '+56 9 8765 4321',
      },
      propiedades: 57,
    },
  },
  {
    slug: 'corredores',
    grupo: 'Corredora',
    titulo: 'Corredores',
    metodo: 'GET',
    ruta: '/corredores',
    ejemplo: '/corredores',
    respuesta: {
      datos: [
        { id: '2f6c…', nombre: 'Ana Rojas', email: 'ana@micorredora.cl', telefono: '+56 9 1234 5678', propiedades: 14 },
      ],
    },
  },
  {
    slug: 'contacto',
    grupo: 'Contactos',
    titulo: 'Enviar un contacto',
    metodo: 'POST',
    ruta: '/contacto',
    ejemplo: '/contacto',
    status: 201,
    respuesta: { ok: true },
    cuerpo: {
      nombre: 'Ana Pérez',
      email: 'ana@correo.cl',
      telefono: '+56 9 1234 5678',
      mensaje: '¿Puedo visitarla el sábado?',
      propiedad: 'PF-7012',
      pagina: 'https://micorredora.cl/propiedades/PF-7012',
      website: '',
    },
    notas:
      'Pon <code>website</code> en un campo oculto del formulario: las personas lo dejan vacío y los robots lo llenan. Si llega con texto, se responde igual pero no se crea nada.',
  },
];

// ---------------------------------------------------------------- piezas

let nTabs = 0;
/** pestañas de código (radios + CSS) */
function pestanas(items: [string, string][]) {
  const g = `t${++nTabs}`;
  const radios = items
    .map(
      ([t], i) =>
        `<input type="radio" name="${g}" id="${g}-${i}"${i ? '' : ' checked'}><label for="${g}-${i}">${esc(t)}</label>`,
    )
    .join('');
  return `<div class="tabs">${radios}<div class="tab-body">${items.map(([, c]) => `<pre><code>${c}</code></pre>`).join('')}</div></div>`;
}

function codigos(e: Endpoint, api: string) {
  const url = `${api}${e.ejemplo}`;
  const cuerpo = e.cuerpo ? JSON.stringify(e.cuerpo, null, 2) : '';
  const curl = e.cuerpo
    ? `curl -X POST "${url}" \\\n  -H "X-Api-Key: sk_live_…" \\\n  -H "Content-Type: application/json" \\\n  -d '${cuerpo}'`
    : `curl "${url}" \\\n  -H "X-Api-Key: sk_live_…"`;
  const js = e.cuerpo
    ? `const r = await fetch("${url}", {\n  method: "POST",\n  headers: {\n    "X-Api-Key": "pk_live_…",\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify(${cuerpo.replace(/\n/g, '\n  ')}),\n});\nconst { ok } = await r.json();`
    : `const r = await fetch("${url}", {\n  headers: { "X-Api-Key": "pk_live_…" },\n});\nconst datos = await r.json();`;
  const php = e.cuerpo
    ? `$ch = curl_init("${url}");\ncurl_setopt_array($ch, [\n  CURLOPT_POST => true,\n  CURLOPT_RETURNTRANSFER => true,\n  CURLOPT_HTTPHEADER => [\n    "X-Api-Key: sk_live_…",\n    "Content-Type: application/json",\n  ],\n  CURLOPT_POSTFIELDS => json_encode([\n${Object.entries(
        e.cuerpo,
      )
        .map(([k, v]) => `    "${k}" => ${JSON.stringify(v)},`)
        .join('\n')}\n  ]),\n]);\n$r = json_decode(curl_exec($ch), true);`
    : `$ch = curl_init("${url}");\ncurl_setopt_array($ch, [\n  CURLOPT_RETURNTRANSFER => true,\n  CURLOPT_HTTPHEADER => ["X-Api-Key: sk_live_…"],\n]);\n$datos = json_decode(curl_exec($ch), true);`;
  return pestanas([
    ['cURL', esc(curl)],
    ['JavaScript', esc(js)],
    ['PHP', esc(php)],
  ]);
}

function tablaParams(titulo: string, params: Param[], requeridos: string[] = []) {
  if (!params.length) return '';
  return `<h4>${titulo}</h4><div class="params">${params
    .map(
      (p) => `<div class="param">
  <div class="param-head"><code class="pname">${esc(p.name)}</code><span class="ptype">${esc(tipo(p))}</span>${
    requeridos.includes(p.name) || p.in === 'path' ? '<span class="preq">obligatorio</span>' : ''
  }</div>
  <p>${esc(p.description)}</p>${
    p.schema?.enum
      ? `<p class="pvals">Valores: ${p.schema.enum
          .filter((v) => v !== null)
          .map((v) => `<code>${esc(v)}</code>`)
          .join(' ')}</p>`
      : ''
  }${p.schema?.default !== undefined ? `<p class="pvals">Por omisión: <code>${esc(p.schema.default)}</code></p>` : ''}
</div>`,
    )
    .join('')}</div>`;
}

// ---------------------------------------------------------------- la página

export function paginaDocs(base: string, spec: Spec) {
  nTabs = 0;
  const api = `${base}/publico`;
  const paths = spec.paths as unknown as Record<
    string,
    Record<string, { summary: string; description?: string; parameters?: Param[]; requestBody?: unknown }>
  >;
  const contacto = spec.components.schemas.Contacto as unknown as {
    required: string[];
    properties: Record<
      string,
      { type?: string; description?: string; format?: string; maxLength?: number; enum?: unknown[] }
    >;
  };
  const prop = spec.components.schemas.Propiedad as unknown as {
    properties: Record<string, { type?: string | string[]; description?: string; enum?: unknown[]; example?: unknown }>;
  };

  const grupos = [...new Set(ENDPOINTS.map((e) => e.grupo))];
  const nav = `
<nav class="side" aria-label="Secciones">
  <p class="side-t">Introducción</p>
  <a href="#inicio">Primeros pasos</a><a href="#llaves">Autenticación</a><a href="#dominios">Dominios y CORS</a>
  <a href="#que-sale">Qué propiedades salen</a><a href="#errores">Errores</a><a href="#limites">Límites y caché</a>
  ${grupos
    .map(
      (g) =>
        `<p class="side-t">${esc(g)}</p>${ENDPOINTS.filter((e) => e.grupo === g)
          .map(
            (e) =>
              `<a href="#${e.slug}"><span class="mini ${e.metodo.toLowerCase()}">${e.metodo}</span>${esc(e.titulo)}</a>`,
          )
          .join('')}`,
    )
    .join('')}
  <p class="side-t">Referencia</p>
  <a href="#objeto-propiedad">Objeto Propiedad</a><a href="${esc(api)}/openapi.json">OpenAPI (JSON)</a>
</nav>`;

  const endpoints = ENDPOINTS.map((e) => {
    const op = paths[e.ruta]?.[e.metodo.toLowerCase()];
    const params = op?.parameters ?? [];
    const cuerpo: Param[] = e.cuerpo
      ? Object.entries(contacto.properties).map(([name, s]) => ({
          name,
          description: s.description ?? '',
          schema: { type: s.type, ...(s.enum ? { enum: s.enum } : {}) },
        }))
      : [];
    return `
<section class="ep" id="${e.slug}">
  <div class="ep-text">
    <p class="eyebrow">${esc(e.grupo)}</p>
    <h2>${esc(e.titulo)}</h2>
    <div class="route"><span class="m ${e.metodo.toLowerCase()}">${e.metodo}</span><code>${esc(e.ruta)}</code></div>
    <p class="lead">${esc(op?.description ?? op?.summary ?? '')}</p>
    ${e.notas ? `<div class="note">${e.notas}</div>` : ''}
    ${tablaParams(
      'Parámetros de ruta',
      params.filter((p) => p.in === 'path'),
    )}
    ${tablaParams(
      'Parámetros de consulta',
      params.filter((p) => p.in === 'query'),
    )}
    ${tablaParams('Cuerpo (JSON)', cuerpo, contacto.required)}
  </div>
  <div class="ep-code">
    <div class="panel"><div class="panel-t">Solicitud</div>${codigos(e, api)}</div>
    <div class="panel"><div class="panel-t">Respuesta <span class="st">${e.status ?? 200}</span></div><pre><code>${json(e.respuesta)}</code></pre></div>
  </div>
</section>`;
  }).join('');

  const campos = Object.entries(prop.properties)
    .map(([k, s]) => {
      const t = Array.isArray(s.type) ? s.type.join(' | ') : (s.type ?? 'object');
      return `<tr><td><code class="pname">${esc(k)}</code></td><td><span class="ptype">${esc(t)}</span></td><td>${esc(s.description ?? '')}${
        s.enum ? ` <span class="muted">(${s.enum.map(esc).join(', ')})</span>` : ''
      }</td></tr>`;
    })
    .join('');

  const errores: [number, string, string][] = [
    [400, '—', 'Un parámetro no es válido. El mensaje dice cuál.'],
    [401, 'SIN_LLAVE', 'Falta la cabecera X-Api-Key.'],
    [401, 'LLAVE_INVALIDA', 'La llave no existe o fue revocada.'],
    [401, 'LLAVE_EN_URL', 'La llave secreta vino en la dirección.'],
    [403, 'DOMINIO_NO_AUTORIZADO', 'El dominio de la web no está autorizado para la llave pública.'],
    [403, 'SIN_DOMINIOS', 'La corredora aún no autoriza ningún dominio.'],
    [403, 'LLAVE_SECRETA_EN_NAVEGADOR', 'Se usó la llave secreta desde un navegador.'],
    [404, 'NO_ENCONTRADA', 'La propiedad no existe o no está publicada en el sitio.'],
    [429, '—', 'Demasiadas solicitudes. Espera los segundos de Retry-After.'],
  ];

  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>API del sitio web · Asset</title>
<style>
:root{--bg:#fbfaf7;--bg2:#f3f1ec;--fg:#1d1c1a;--muted:#6e6a63;--line:#e7e3db;--acc:#3346c7;--acc-bg:#eef0fd;--code:#16171b;--code-fg:#e6e4df;--code-line:#2a2b31;--get:#1f7a4d;--get-bg:#e3f4ea;--post:#3346c7;--post-bg:#e7eafc;--warn-bg:#fdf6e7;--warn-line:#f0dfb5}
@media (prefers-color-scheme:dark){:root{--bg:#1a1a19;--bg2:#222220;--fg:#ecebe7;--muted:#a19d94;--line:#33322f;--acc:#8b9cff;--acc-bg:#262a45;--code:#111214;--code-line:#26272c;--get:#6fd39f;--get-bg:#1d3328;--post:#9fadff;--post-bg:#262b4a;--warn-bg:#2d2819;--warn-line:#4d4226}}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:76px}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.65 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;-webkit-font-smoothing:antialiased}
a{color:var(--acc);text-decoration:none}a:hover{text-decoration:underline}
code,pre{font:13px/1.6 ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,monospace}
p code,li code,td code,.note code,.pvals code{background:var(--bg2);border:1px solid var(--line);padding:1px 5px;border-radius:5px;font-size:12.5px}
header{position:sticky;top:0;z-index:5;height:60px;display:flex;align-items:center;gap:14px;padding:0 28px;background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.logo{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:8px;background:var(--acc);color:#fff;font-weight:700;font-size:14px}
header b{font-weight:600}header .sep{color:var(--line)}header .ver{font-size:12px;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:1px 9px}
header .sp{flex:1}header a.btn{font-size:13px;color:var(--fg);border:1px solid var(--line);border-radius:8px;padding:5px 11px;background:var(--bg)}
.wrap{display:grid;grid-template-columns:268px minmax(0,1fr)}
.side{position:sticky;top:60px;height:calc(100vh - 60px);overflow:auto;padding:22px 14px 40px 22px;border-right:1px solid var(--line)}
.side-t{margin:20px 0 6px 10px;font-size:11.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}.side-t:first-child{margin-top:0}
.side a{display:flex;align-items:center;gap:8px;padding:5px 10px;border-radius:7px;color:var(--fg);font-size:14px}.side a:hover{background:var(--bg2);text-decoration:none}
.mini{font:600 9.5px/1 ui-monospace,monospace;padding:3px 4px;border-radius:4px;min-width:32px;text-align:center}
.get{color:var(--get);background:var(--get-bg)}.post{color:var(--post);background:var(--post-bg)}
main{min-width:0;padding:0 40px 120px}
.intro{max-width:760px;padding:48px 0 8px}
.intro h1{font-size:38px;line-height:1.15;letter-spacing:-.02em;margin:6px 0 14px;font-weight:650}
.eyebrow{margin:0;font-size:13px;font-weight:600;color:var(--acc)}
.lead{font-size:16.5px;color:var(--muted);margin:10px 0 18px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin:26px 0 8px}
.card{display:block;border:1px solid var(--line);border-radius:12px;padding:16px;background:var(--bg);color:var(--fg)}.card:hover{border-color:var(--acc);text-decoration:none}
.card b{display:block;margin-bottom:4px}.card span{font-size:13.5px;color:var(--muted)}
.doc{max-width:760px;padding-top:34px;margin-top:34px;border-top:1px solid var(--line)}
.doc h2,.ep h2{font-size:26px;letter-spacing:-.015em;margin:4px 0 10px;font-weight:650}
h4{margin:28px 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:600}
ol.steps{counter-reset:s;list-style:none;padding:0;margin:18px 0}ol.steps li{counter-increment:s;position:relative;padding:0 0 18px 44px}
ol.steps li::before{content:counter(s);position:absolute;left:0;top:0;width:28px;height:28px;border-radius:50%;background:var(--acc-bg);color:var(--acc);display:grid;place-items:center;font-weight:600;font-size:13px}
ol.steps li b{display:block}
.note{background:var(--warn-bg);border:1px solid var(--warn-line);border-radius:10px;padding:12px 14px;font-size:14px;margin:16px 0}
.info{background:var(--acc-bg);border:1px solid color-mix(in srgb,var(--acc) 25%,transparent);border-radius:10px;padding:12px 14px;font-size:14px;margin:16px 0}
table{border-collapse:collapse;width:100%;font-size:14px}td,th{border-bottom:1px solid var(--line);padding:9px 10px;text-align:left;vertical-align:top}th{font-size:12px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.04em}
.muted{color:var(--muted)}
.ep{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:44px;padding-top:40px;margin-top:40px;border-top:1px solid var(--line)}
.ep-code{position:sticky;top:84px;align-self:start;display:flex;flex-direction:column;gap:14px}
.route{display:inline-flex;align-items:center;gap:10px;border:1px solid var(--line);background:var(--bg2);border-radius:9px;padding:6px 12px 6px 6px}
.m{font:600 11.5px/1 ui-monospace,monospace;padding:5px 8px;border-radius:6px}
.params{border-top:1px solid var(--line)}.param{padding:12px 0;border-bottom:1px solid var(--line)}.param p{margin:4px 0 0;font-size:14px;color:var(--muted)}
.param-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px}.pname{font-weight:600;font-size:13.5px}
.ptype{font:12px ui-monospace,monospace;color:var(--muted)}.preq{font-size:11.5px;color:#c2410c;font-weight:600}
.pvals{font-size:13px!important}
.panel{border-radius:12px;background:var(--code);color:var(--code-fg);overflow:hidden;border:1px solid var(--code-line)}
.panel-t{display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#9a978f;padding:9px 14px;border-bottom:1px solid var(--code-line)}
.st{font:600 11px ui-monospace,monospace;color:#6fd39f}
.panel pre{margin:0;padding:14px 16px;overflow:auto;max-height:460px}
.tabs>input{position:absolute;opacity:0;pointer-events:none}
.tabs>label{display:inline-block;font-size:12.5px;color:#9a978f;padding:9px 12px;cursor:pointer;border-bottom:2px solid transparent}
.tabs>label:first-of-type{margin-left:4px}
.tabs>input:checked+label{color:#fff;border-bottom-color:#8b9cff}
.tabs>input:focus-visible+label{outline:2px solid #8b9cff;outline-offset:-2px}
.tab-body{border-top:1px solid var(--code-line)}.tab-body pre{display:none}
.tabs>input:nth-of-type(1):checked~.tab-body pre:nth-child(1),.tabs>input:nth-of-type(2):checked~.tab-body pre:nth-child(2),.tabs>input:nth-of-type(3):checked~.tab-body pre:nth-child(3){display:block}
.k{color:#9fb4ff}.s{color:#a8e0b0}.n{color:#f5b97a}.l{color:#e79bd8}
.code-solo{border-radius:12px;background:var(--code);color:var(--code-fg);padding:14px 16px;overflow:auto;border:1px solid var(--code-line)}
footer{margin-top:80px;padding-top:20px;border-top:1px solid var(--line);font-size:13px;color:var(--muted)}
@media (max-width:1180px){.ep{grid-template-columns:1fr;gap:22px}.ep-code{position:static}}
@media (max-width:860px){.wrap{grid-template-columns:1fr}.side{display:none}main{padding:0 18px 80px}header{padding:0 18px}.intro h1{font-size:30px}}
</style></head><body>
<header><span class="logo">A</span><b>Asset</b><span class="sep">/</span><span>API del sitio web</span><span class="ver">v${esc(spec.info.version)}</span><span class="sp"></span><a class="btn" href="${esc(api)}/openapi.json">OpenAPI</a></header>
<div class="wrap">
${nav}
<main>
<section class="intro" id="inicio">
  <p class="eyebrow">Primeros pasos</p>
  <h1>API del sitio web</h1>
  <p class="lead">Muestra en la web de tu corredora las propiedades que publicas en Asset y recibe los contactos del formulario directo en Leads.</p>
  <div class="cards">
    <a class="card" href="#listar-propiedades"><b>Listar propiedades</b><span>Filtros, orden y páginas para tu buscador.</span></a>
    <a class="card" href="#obtener-propiedad"><b>Ficha de propiedad</b><span>Fotos, características y contacto del corredor.</span></a>
    <a class="card" href="#contacto"><b>Formulario de contacto</b><span>Cada consulta llega como lead a Asset.</span></a>
  </div>
  <ol class="steps">
    <li><b>Autoriza tu dominio</b>En Asset › Configuración › Integraciones › Sitio web agrega el dominio de tu web, por ejemplo <code>micorredora.cl</code> o <code>localhost</code> para probar.</li>
    <li><b>Crea una llave</b>Pública si tu web llama a la API desde el navegador; secreta si la llama desde su servidor. Se muestra una sola vez.</li>
    <li><b>Elige qué se publica</b>Una por una en Publicar › Sitio web, o activa «Publicar todas las disponibles».</li>
    <li><b>Haz tu primera llamada</b>Todas las rutas parten de <code>${esc(api)}</code>.</li>
  </ol>
  <pre class="code-solo"><code>curl "${esc(api)}/propiedades?porPagina=3" \\
  -H "X-Api-Key: sk_live_…"</code></pre>
</section>

<section class="doc" id="llaves">
  <p class="eyebrow">Introducción</p>
  <h2>Autenticación</h2>
  <p>Cada solicitud lleva una llave de la corredora en la cabecera <code>X-Api-Key</code>. Hay dos tipos:</p>
  <table><thead><tr><th>Llave</th><th>Dónde se usa</th><th>Reglas</th></tr></thead><tbody>
    <tr><td><code>pk_live_…</code><br><span class="muted">pública</span></td><td>En el navegador (JavaScript de la web).</td><td>Solo funciona desde los dominios autorizados. También puede ir en la dirección como <code>?key=</code>.</td></tr>
    <tr><td><code>sk_live_…</code><br><span class="muted">secreta</span></td><td>En el servidor de la web (PHP, Node, WordPress, Next.js…).</td><td>Se rechaza si llega desde un navegador. Nunca la pongas en código que vea el visitante.</td></tr>
  </tbody></table>
  <div class="note">Si una llave se filtra, revócala en Asset y crea otra. La anterior deja de funcionar en menos de un minuto.</div>
</section>

<section class="doc" id="dominios">
  <p class="eyebrow">Introducción</p>
  <h2>Dominios y CORS</h2>
  <p>La llave pública solo responde a las webs de los dominios autorizados. Se aceptan:</p>
  <ul><li><code>micorredora.cl</code>: ese dominio exacto (cualquier puerto).</li><li><code>*.micorredora.cl</code>: el dominio y todos sus subdominios.</li><li><code>localhost</code>: para desarrollar en tu equipo.</li></ul>
  <p>La API responde las consultas previas del navegador (CORS) y deja leer la cabecera <code>ETag</code>.</p>
</section>

<section class="doc" id="que-sale">
  <p class="eyebrow">Introducción</p>
  <h2>Qué propiedades salen</h2>
  <p>Por cada operación (venta o arriendo), una propiedad sale en la web si la corredora la publicó en el canal «Sitio web» o si activó «Publicar todas las disponibles».</p>
  <div class="info">Nunca salen las pausadas o retiradas del sitio, archivadas, vendidas o arrendadas. Tampoco datos del propietario ni notas internas.</div>
</section>

<section class="doc" id="errores">
  <p class="eyebrow">Introducción</p>
  <h2>Errores</h2>
  <p>Los errores vienen en JSON con <code>statusCode</code>, <code>message</code> (en español, para mostrar o registrar) y, cuando aplica, un <code>code</code> estable para tu programa.</p>
  <pre class="code-solo"><code>${json({ statusCode: 403, message: 'Este dominio no está autorizado para la llave (https://otra.cl).', code: 'DOMINIO_NO_AUTORIZADO' })}</code></pre>
  <table><thead><tr><th>HTTP</th><th>code</th><th>Qué pasó</th></tr></thead><tbody>
  ${errores.map(([h, c, t]) => `<tr><td><code>${h}</code></td><td>${c === '—' ? '<span class="muted">—</span>' : `<code>${c}</code>`}</td><td>${esc(t)}</td></tr>`).join('')}
  </tbody></table>
</section>

<section class="doc" id="limites">
  <p class="eyebrow">Introducción</p>
  <h2>Límites y caché</h2>
  <ul>
    <li>600 consultas por minuto por visitante (o por servidor) y 5 envíos de contacto por minuto. Al pasarte llega <code>429</code> con <code>Retry-After</code>.</li>
    <li>Lo que cambia en Asset se ve en la API en un minuto como máximo.</li>
    <li>Las respuestas traen <code>ETag</code>: reenvía <code>If-None-Match</code> y, si nada cambió, llega <code>304</code> sin cuerpo.</li>
  </ul>
</section>

${endpoints}

<section class="doc" id="objeto-propiedad">
  <p class="eyebrow">Referencia</p>
  <h2>Objeto Propiedad</h2>
  <p>Lo que trae cada propiedad en los listados. La ficha (<a href="#obtener-propiedad">obtener una propiedad</a>) agrega <code>descripcion</code>, <code>fotos</code>, <code>caracteristicas</code> y <code>contacto</code>.</p>
  <table><thead><tr><th>Campo</th><th>Tipo</th><th>Descripción</th></tr></thead><tbody>${campos}</tbody></table>
  <footer>Asset · API del sitio web v${esc(spec.info.version)} · <a href="${esc(api)}/openapi.json">openapi.json</a></footer>
</section>
</main>
</div>
</body></html>`;
}
