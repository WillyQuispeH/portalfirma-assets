// Documentación de la API del sitio web: GET /v1/publico/openapi.json (OpenAPI 3.1) y GET /v1/publico/docs (página para
// el desarrollador de la web). Las dos son públicas (sin llave) y salen del mismo objeto: si cambia un endpoint, se cambia aquí.
import { Controller, Get, Header } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Publico } from '../auth/usuario-actual';
import type { Env } from '../config/env';
import { paginaDocs as pagina } from './docs-pagina';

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
            titulo: { type: 'string', description: 'Título del aviso' },
            tipo: { type: 'string', enum: TIPOS, description: 'Tipo de propiedad' },
            tipoNombre: { type: 'string', example: 'Departamento', description: 'Tipo para mostrar' },
            operaciones: {
              type: 'array',
              items: ref('Operacion'),
              description: 'Venta y/o arriendo, cada una con su precio y moneda (precio null = a consultar)',
            },
            gastosComunes: { type: ['number', 'null'], description: 'En pesos' },
            direccion: { type: ['string', 'null'], description: 'Dirección exacta' },
            unidad: { type: ['string', 'null'], example: 'Depto 504', description: 'Departamento, oficina o lote' },
            comuna: { type: ['string', 'null'], description: 'Comuna' },
            region: { type: ['string', 'null'], description: 'Región' },
            ubicacion: {
              type: ['object', 'null'],
              properties: { lat: { type: 'number' }, lng: { type: 'number' } },
              description: 'Coordenadas { lat, lng } para el mapa',
            },
            dormitorios: { type: ['integer', 'null'], description: 'Dormitorios' },
            banos: { type: ['integer', 'null'], description: 'Baños' },
            estacionamientos: { type: ['integer', 'null'], description: 'Estacionamientos' },
            bodegas: { type: ['integer', 'null'], description: 'Bodegas' },
            superficieUtil: { type: ['number', 'null'], description: 'm² útiles o construidos' },
            superficieTotal: { type: ['number', 'null'], description: 'm² totales o de terreno' },
            amoblado: { type: 'boolean', description: 'Se entrega amoblada' },
            destacada: { type: 'boolean', description: 'La corredora la destacó en el sitio' },
            portada: { type: ['string', 'null'], format: 'uri', description: 'Primera foto' },
            cantidadFotos: { type: 'integer', description: 'Cuántas fotos tiene la ficha' },
            corredorId: { type: ['string', 'null'], description: 'El corredor a cargo (ver /corredores)' },
            actualizada: { type: 'string', format: 'date-time', description: 'Último cambio (ISO 8601)' },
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
            nombre: { type: 'string', example: 'Ana Pérez', description: 'Nombre de quien escribe' },
            email: { type: 'string', format: 'email', description: 'Correo (correo o teléfono, al menos uno)' },
            telefono: {
              type: 'string',
              example: '+56 9 1234 5678',
              description: 'Teléfono o WhatsApp (correo o teléfono, al menos uno)',
            },
            mensaje: { type: 'string', maxLength: 2000, description: 'Lo que escribió (hasta 2000 caracteres)' },
            propiedad: {
              type: 'string',
              description: 'Código de la propiedad (si escribe desde una ficha)',
              example: 'PF-7012',
            },
            operacion: {
              type: 'string',
              enum: ['venta', 'arriendo'],
              description: 'Si la propiedad está en venta y arriendo, cuál le interesa',
            },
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

/** la página de la documentación (HTML sin scripts) */
export function paginaDocs(base: string) {
  return pagina(base, especificacion(base));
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
