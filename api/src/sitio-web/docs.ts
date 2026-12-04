// Documentación de la API del sitio web: GET /v1/publico/openapi.json (OpenAPI 3.1) y GET /v1/publico/docs (página para
// el desarrollador de la web). Las dos son públicas (sin llave) y salen del mismo objeto: si cambia un endpoint, se cambia aquí.
import { Controller, Get, Header } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Publico } from '../auth/usuario-actual';
import type { Env } from '../config/env';

const TIPOS = [
  'casa',
  'departamento',
  'oficina',
  'sitio',
  'local_comercial',
  'industrial',
  'agricola',
  'parcela',
  'estacionamiento',
  'terreno_construccion',
  'bodega',
];

const p = (
  name: string,
  description: string,
  schema: Record<string, unknown> = { type: 'string' },
  ejemplo?: unknown,
) => ({
  name,
  in: 'query',
  required: false,
  description,
  schema,
  ...(ejemplo !== undefined ? { example: ejemplo } : {}),
});
const ruta = (name: string, description: string) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string' },
});
const ref = (n: string) => ({ $ref: `#/components/schemas/${n}` });
const ok = (schema: Record<string, unknown>, description = 'OK') => ({
  200: { description, content: { 'application/json': { schema } } },
  401: ref401,
  403: ref403,
});
const ref401 = { $ref: '#/components/responses/SinLlave' };
const ref403 = { $ref: '#/components/responses/NoAutorizado' };

export function especificacion(base: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Asset · API del sitio web',
      version: '1.0.0',
      description:
        'Muestra en el sitio web de la corredora las propiedades que publica desde Asset y recibe los contactos del formulario como leads.',
    },
    servers: [{ url: `${base}/publico` }],
    security: [{ llave: [] }],
    components: {
      securitySchemes: {
        llave: {
          type: 'apiKey',
          in: 'header',
          name: 'X-Api-Key',
          description:
            'Llave de la corredora (Asset › Configuración › Integraciones › Sitio web). La pública (pk_live_…) se usa en el navegador y solo desde los dominios autorizados; la secreta (sk_live_…) solo desde el servidor de la web.',
        },
      },
      responses: {
        SinLlave: {
          description: 'Falta la llave o no es válida',
          content: { 'application/json': { schema: ref('Error') } },
        },
        NoAutorizado: {
          description: 'Dominio no autorizado, o llave secreta usada en el navegador',
          content: { 'application/json': { schema: ref('Error') } },
        },
      },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            statusCode: { type: 'integer' },
            message: { type: 'string' },
            code: { type: 'string', example: 'DOMINIO_NO_AUTORIZADO' },
          },
        },
        Operacion: {
          type: 'object',
          properties: {
            operacion: { type: 'string', enum: ['venta', 'arriendo'] },
            precio: { type: ['number', 'null'], description: 'null = precio a consultar', example: 8500 },
            moneda: { type: ['string', 'null'], enum: ['UF', 'CLP', 'USD', null] },
          },
        },
        Propiedad: {
          type: 'object',
          properties: {
            codigo: {
              type: 'string',
              example: 'PF-7012',
              description: 'Identificador de la propiedad (úsalo en la URL de la ficha)',
            },
            titulo: { type: 'string' },
            tipo: { type: 'string', enum: TIPOS },
            tipoNombre: { type: 'string', example: 'Departamento' },
            operaciones: { type: 'array', items: ref('Operacion') },
            gastosComunes: { type: ['number', 'null'], description: 'En pesos' },
            direccion: { type: ['string', 'null'] },
            unidad: { type: ['string', 'null'], example: 'Depto 504' },
            comuna: { type: ['string', 'null'] },
            region: { type: ['string', 'null'] },
            ubicacion: { type: ['object', 'null'], properties: { lat: { type: 'number' }, lng: { type: 'number' } } },
            dormitorios: { type: ['integer', 'null'] },
            banos: { type: ['integer', 'null'] },
            estacionamientos: { type: ['integer', 'null'] },
            bodegas: { type: ['integer', 'null'] },
            superficieUtil: { type: ['number', 'null'], description: 'm² útiles o construidos' },
            superficieTotal: { type: ['number', 'null'], description: 'm² totales o de terreno' },
            amoblado: { type: 'boolean' },
            destacada: { type: 'boolean' },
            portada: { type: ['string', 'null'], format: 'uri', description: 'Primera foto' },
            cantidadFotos: { type: 'integer' },
            corredorId: { type: ['string', 'null'], description: 'El corredor a cargo (ver /corredores)' },
            actualizada: { type: 'string', format: 'date-time' },
          },
        },
        PropiedadDetalle: {
          allOf: [
            ref('Propiedad'),
            {
              type: 'object',
              properties: {
                descripcion: { type: 'string' },
                fotos: { type: 'array', items: { type: 'string', format: 'uri' } },
                caracteristicas: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string', example: 'piscina' },
                      nombre: { type: 'string', example: 'Piscina' },
                      valor: { type: ['boolean', 'number', 'string'] },
                    },
                  },
                },
                contacto: {
                  type: 'object',
                  description: 'El corredor a cargo o, si no hay, el contacto general de la corredora',
                  properties: {
                    nombre: { type: ['string', 'null'] },
                    email: { type: ['string', 'null'] },
                    telefono: { type: ['string', 'null'] },
                    whatsapp: { type: ['string', 'null'] },
                  },
                },
              },
            },
          ],
        },
        Pagina: {
          type: 'object',
          properties: {
            datos: { type: 'array', items: ref('Propiedad') },
            pagina: { type: 'integer' },
            porPagina: { type: 'integer' },
            total: { type: 'integer' },
            paginas: { type: 'integer' },
          },
        },
        Lista: { type: 'object', properties: { datos: { type: 'array', items: ref('Propiedad') } } },
        Contacto: {
          type: 'object',
          required: ['nombre'],
          description: 'Pide al menos un correo o un teléfono.',
          properties: {
            nombre: { type: 'string', example: 'Ana Pérez' },
            email: { type: 'string', format: 'email' },
            telefono: { type: 'string', example: '+56 9 1234 5678' },
            mensaje: { type: 'string', maxLength: 2000 },
            propiedad: {
              type: 'string',
              description: 'Código de la propiedad (si escribe desde una ficha)',
              example: 'PF-7012',
            },
            operacion: { type: 'string', enum: ['venta', 'arriendo'] },
            pagina: { type: 'string', description: 'URL de la página desde donde escribió' },
            website: {
              type: 'string',
              description:
                'Trampa para robots: ponla en un campo oculto y déjala vacía. Si llega con texto, no se crea nada.',
            },
          },
        },
      },
    },
    paths: {
      '/propiedades': {
        get: {
          summary: 'Listado de propiedades',
          description: 'Con filtros, orden y páginas. Los filtros de lista aceptan varios valores separados por coma.',
          parameters: [
            p('operacion', 'venta o arriendo', { type: 'string', enum: ['venta', 'arriendo'] }),
            p('tipo', `Uno o más tipos: ${TIPOS.join(', ')}`, { type: 'string' }, 'casa,departamento'),
            p(
              'comuna',
              'Una o más comunas (sin importar tildes ni mayúsculas)',
              { type: 'string' },
              'Providencia,Ñuñoa',
            ),
            p('region', 'Región', { type: 'string' }),
            p(
              'moneda',
              'Moneda del precio. Obligatoria si filtras por precio: solo salen las propiedades en esa moneda',
              { type: 'string', enum: ['UF', 'CLP', 'USD'] },
            ),
            p('precioMin', 'Precio mínimo', { type: 'number' }),
            p('precioMax', 'Precio máximo', { type: 'number' }),
            p('dormitorios', 'Mínimo de dormitorios', { type: 'integer' }),
            p('banos', 'Mínimo de baños', { type: 'integer' }),
            p('estacionamientos', 'Mínimo de estacionamientos', { type: 'integer' }),
            p('superficieMin', 'm² mínimos', { type: 'number' }),
            p('superficieMax', 'm² máximos', { type: 'number' }),
            p('amoblado', 'true o false', { type: 'boolean' }),
            p('destacadas', 'true = solo las destacadas', { type: 'boolean' }),
            p('corredor', 'Solo las de un corredor (id de /corredores)', { type: 'string' }),
            p('q', 'Texto libre: código, título, dirección o comuna', { type: 'string' }),
            p('orden', 'Orden', {
              type: 'string',
              enum: ['recientes', 'precio_asc', 'precio_desc', 'superficie_desc'],
              default: 'recientes',
            }),
            p('pagina', 'Página (desde 1)', { type: 'integer', default: 1 }),
            p('porPagina', 'Resultados por página (máx. 50)', { type: 'integer', default: 20 }),
          ],
          responses: ok(ref('Pagina')),
        },
      },
      '/propiedades/{codigo}': {
        get: {
          summary: 'Ficha de una propiedad',
          parameters: [ruta('codigo', 'Código de la propiedad')],
          responses: {
            ...ok(ref('PropiedadDetalle')),
            404: { description: 'No existe o no está publicada en el sitio' },
          },
        },
      },
      '/propiedades/{codigo}/similares': {
        get: {
          summary: 'Propiedades parecidas',
          description: 'Hasta 6: mismo tipo y operación, primero la misma comuna y el precio más cercano.',
          parameters: [ruta('codigo', 'Código de la propiedad')],
          responses: ok(ref('Lista')),
        },
      },
      '/destacadas': {
        get: {
          summary: 'Para la portada',
          description: 'Las destacadas o, si no hay, las más recientes.',
          parameters: [p('cantidad', 'Cuántas (1 a 12)', { type: 'integer', default: 6 })],
          responses: ok(ref('Lista')),
        },
      },
      '/filtros': {
        get: {
          summary: 'Opciones del buscador',
          description:
            'Operaciones, tipos, comunas, regiones y rangos de precio que existen hoy, con cuántas propiedades tiene cada uno.',
          responses: ok({ type: 'object' }),
        },
      },
      '/corredora': {
        get: {
          summary: 'Datos de la corredora',
          description: 'Nombre, logo (URL) y contacto general.',
          responses: ok({ type: 'object' }),
        },
      },
      '/corredores': {
        get: { summary: 'Corredores con propiedades en el sitio', responses: ok({ type: 'object' }) },
      },
      '/contacto': {
        post: {
          summary: 'Formulario «Me interesa»',
          description:
            'Crea un lead en Asset (canal «Sitio web») o suma el mensaje al lead que ya existe con ese teléfono o correo. Si viene de una propiedad, se le avisa por WhatsApp al corredor a cargo. Máximo 5 envíos por minuto por visitante.',
          requestBody: { required: true, content: { 'application/json': { schema: ref('Contacto') } } },
          responses: {
            201: {
              description: 'Recibido',
              content: { 'application/json': { schema: { type: 'object', properties: { ok: { type: 'boolean' } } } } },
            },
            400: { description: 'Datos incompletos' },
            401: ref401,
            403: ref403,
            429: { description: 'Demasiados envíos: espera un minuto' },
          },
        },
      },
    },
  };
}

const esc = (s: unknown) =>
  (typeof s === 'string' ? s : s == null ? '' : JSON.stringify(s)).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
  );

/** la página de la documentación (HTML sin scripts) */
export function paginaDocs(base: string) {
  const e = especificacion(base);
  const api = `${base}/publico`;
  const endpoints = Object.entries(e.paths)
    .flatMap(([ruta, ops]) =>
      Object.entries(
        ops as Record<
          string,
          {
            summary: string;
            description?: string;
            parameters?: { name: string; description: string; schema?: { enum?: unknown[]; default?: unknown } }[];
          }
        >,
      ).map(
        ([metodo, op]) => `
<section id="${esc(metodo + ruta.replace(/[^a-z]/gi, '-'))}">
  <h3><span class="m ${metodo}">${metodo.toUpperCase()}</span> <code>${esc(ruta)}</code></h3>
  <p><b>${esc(op.summary)}</b>${op.description ? ' — ' + esc(op.description) : ''}</p>
  ${op.parameters?.length ? `<table><thead><tr><th>Parámetro</th><th>Descripción</th></tr></thead><tbody>${op.parameters.map((x) => `<tr><td><code>${esc(x.name)}</code></td><td>${esc(x.description)}${x.schema?.enum ? ` <span class="g">(${x.schema.enum.map(esc).join(', ')})</span>` : ''}${x.schema?.default !== undefined ? ` <span class="g">(por omisión: ${esc(x.schema.default)})</span>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}
</section>`,
      ),
    )
    .join('');
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>API del sitio web · Asset</title>
<style>
body{font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1d2433;max-width:920px;margin:0 auto;padding:32px 20px 80px}
h1{font-size:28px;margin:0 0 4px}h2{margin-top:40px;border-bottom:1px solid #e3e6ee;padding-bottom:6px}h3{margin:28px 0 6px;font-size:17px}
code,pre{font:13px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace}pre{background:#0f172a;color:#e2e8f0;padding:14px 16px;border-radius:8px;overflow:auto}
p code,td code,li code{background:#eef1f7;padding:1px 5px;border-radius:4px}table{border-collapse:collapse;width:100%;font-size:14px}
td,th{border-bottom:1px solid #e3e6ee;padding:6px 8px;text-align:left;vertical-align:top}th{color:#5b6478;font-weight:600}
.m{display:inline-block;min-width:46px;text-align:center;border-radius:4px;color:#fff;font-size:12px;padding:2px 6px;margin-right:6px}.get{background:#2563eb}.post{background:#16a34a}
.g{color:#5b6478}.aviso{background:#fff7e6;border:1px solid #f3d9a4;padding:10px 14px;border-radius:8px}
</style></head><body>
<h1>API del sitio web</h1>
<p class="g">Asset · versión ${esc(e.info.version)} · <a href="${esc(api)}/openapi.json">openapi.json</a></p>
<p>${esc(e.info.description)}</p>

<h2>Cómo empezar</h2>
<ol>
<li>En Asset, el administrador entra a <b>Configuración › Integraciones › Sitio web</b> (o se lo pide a soporte de Portalfirma).</li>
<li>Agrega los dominios de la web (por ejemplo <code>micorredora.cl</code>, <code>*.micorredora.cl</code> o <code>localhost</code> para probar).</li>
<li>Crea una llave: <b>pública</b> si la web llama a la API desde el navegador, <b>secreta</b> si la llama desde su servidor. La llave completa se muestra una sola vez.</li>
<li>Elige qué propiedades salen: una por una (Publicar › Sitio web) o todas las disponibles.</li>
</ol>
<p>Dirección base: <code>${esc(api)}</code></p>

<h2>Llave</h2>
<p>Va en la cabecera <code>X-Api-Key</code>. La llave pública también puede ir en la dirección (<code>?key=pk_live_…</code>).</p>
<table><thead><tr><th>Llave</th><th>Dónde se usa</th><th>Reglas</th></tr></thead><tbody>
<tr><td><code>pk_live_…</code> pública</td><td>Navegador (JavaScript de la web)</td><td>Solo desde los dominios autorizados. El formulario de contacto exige venir del dominio.</td></tr>
<tr><td><code>sk_live_…</code> secreta</td><td>Servidor de la web (PHP, Node, WordPress, Next.js…)</td><td>Si llega desde un navegador se rechaza. Nunca la pongas en el código que ve el visitante.</td></tr>
</tbody></table>
<p class="aviso">Si una llave se filtra, elimínala en Asset y crea otra: la anterior deja de funcionar en menos de un minuto.</p>

<h2>Ejemplos</h2>
<p>Desde el navegador (llave pública):</p>
<pre>const API = '${esc(api)}';
const LLAVE = 'pk_live_…';

const r = await fetch(\`\${API}/propiedades?operacion=venta&amp;comuna=Providencia&amp;orden=precio_asc\`, {
  headers: { 'X-Api-Key': LLAVE },
});
const { datos, total, paginas } = await r.json();</pre>
<p>Desde el servidor (llave secreta):</p>
<pre>curl -H "X-Api-Key: sk_live_…" "${esc(api)}/propiedades/PF-7012"</pre>
<p>Formulario de contacto:</p>
<pre>await fetch(\`\${API}/contacto\`, {
  method: 'POST',
  headers: { 'X-Api-Key': LLAVE, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    nombre: 'Ana Pérez', telefono: '+56 9 1234 5678', email: 'ana@correo.cl',
    mensaje: '¿Puedo visitarla el sábado?', propiedad: 'PF-7012',
    pagina: location.href,
    website: '', // campo oculto: los robots lo llenan
  }),
});</pre>

<h2>Endpoints</h2>
${endpoints}

<h2>Respuestas</h2>
<ul>
<li>Todo es JSON en UTF-8. Los listados vienen en <code>datos</code>.</li>
<li>Precios: <code>operaciones[].precio</code> y <code>moneda</code> (<code>UF</code>, <code>CLP</code> o <code>USD</code>); <code>null</code> = precio a consultar. Una propiedad puede estar en venta y arriendo a la vez.</li>
<li>Los cambios hechos en Asset se ven en la API en un minuto como máximo.</li>
<li>Las respuestas traen <code>ETag</code>: si reenvías <code>If-None-Match</code> y nada cambió, llega <code>304</code> sin cuerpo.</li>
<li>Límite: 600 consultas por minuto por visitante (o por servidor) y 5 envíos de contacto por minuto.</li>
</ul>
<h3>Errores</h3>
<table><thead><tr><th>HTTP</th><th>code</th><th>Qué pasó</th></tr></thead><tbody>
<tr><td>401</td><td><code>SIN_LLAVE</code></td><td>Falta la cabecera <code>X-Api-Key</code>.</td></tr>
<tr><td>401</td><td><code>LLAVE_INVALIDA</code></td><td>La llave no existe o fue eliminada.</td></tr>
<tr><td>401</td><td><code>LLAVE_EN_URL</code></td><td>La llave secreta vino en la dirección.</td></tr>
<tr><td>403</td><td><code>DOMINIO_NO_AUTORIZADO</code></td><td>El dominio de la web no está en la lista de la llave pública.</td></tr>
<tr><td>403</td><td><code>SIN_DOMINIOS</code></td><td>La corredora no autorizó ningún dominio todavía.</td></tr>
<tr><td>403</td><td><code>LLAVE_SECRETA_EN_NAVEGADOR</code></td><td>Se usó la llave secreta desde un navegador.</td></tr>
<tr><td>404</td><td><code>NO_ENCONTRADA</code></td><td>La propiedad no existe o no está publicada en el sitio.</td></tr>
<tr><td>400</td><td>—</td><td>Un parámetro no es válido (el mensaje dice cuál).</td></tr>
<tr><td>429</td><td>—</td><td>Demasiadas consultas: espera un minuto.</td></tr>
</tbody></table>
</body></html>`;
}

@Controller('publico')
export class DocsWebController {
  private readonly base: string;
  constructor(config: ConfigService<Env, true>) {
    this.base = `${config.get('API_URL_PUBLICA', { infer: true })}/v1`;
  }

  /** GET /v1/publico/openapi.json */
  @Get('openapi.json')
  @Publico()
  @Header('Cache-Control', 'public, max-age=300')
  openapi() {
    return especificacion(this.base);
  }

  /** GET /v1/publico/docs */
  @Get('docs')
  @Publico()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=300')
  docs() {
    return paginaDocs(this.base);
  }
}
