// Las plantillas de WhatsApp que Asset usa (las que se mandan fuera de las 24 h). Cada corredora en «Meta propio» las tiene en
// SU cuenta de WhatsApp Business: soporte las envía a revisión de Meta desde asset-admin (una vez por cuenta).
//  · `nombre` es la etiqueta de Asset en minúsculas con «_» (lo mismo que ClienteCanales manda al enviar);
//  · `variables` son las claves de `campos` que Asset entrega, en el orden de {{1}}, {{2}}…; los textos de wechatia con los
//    mismos nombres y variables ya fueron aprobados por Meta, así que sirven de guía para que esta también lo sea;
//  · un botón «URL» lleva su variable al final de la dirección ({{1}} del botón); los de respuesta rápida no llevan variable.
// Meta no deja variables al principio ni al final del cuerpo, ni saltos de línea dentro de una variable.

export interface BotonPlantilla {
  tipo: 'QUICK_REPLY' | 'URL';
  texto: string;
  /** URL: lo que va después de «<dirección de la API>/whatsapp/lead/» (clave de `campos`) */
  variable?: string;
  /** URL: el tramo fijo de la dirección, sin el dominio */
  ruta?: string;
  /** URL: un valor de ejemplo para la variable (Meta lo pide) */
  ejemplo?: string;
}

export interface PlantillaCatalogo {
  nombre: string;
  titulo: string;
  /** para qué se manda (lo ve soporte) */
  uso: string;
  categoria: 'UTILITY' | 'MARKETING';
  idioma: 'es';
  cuerpo: string;
  variables: string[];
  /** un valor de ejemplo por variable (Meta lo exige para revisarla) */
  ejemplos: string[];
  botones?: BotonPlantilla[];
}

export const PLANTILLAS: PlantillaCatalogo[] = [
  {
    nombre: 'asset_confirmar_visita',
    titulo: 'Confirmar visita',
    uso: 'Confirma con el interesado una visita agendada (responde SÍ).',
    categoria: 'UTILITY',
    idioma: 'es',
    cuerpo:
      'Hola {{1}}, te escribe {{2}}. Te confirmo tu visita a la propiedad {{3}} el {{4}} a las {{5}}. ¿Me confirmas tu asistencia respondiendo SÍ? Si no puedes, avísame por aquí y buscamos otro horario.',
    variables: ['nombre', 'remitente', 'propiedad', 'fecha', 'hora'],
    ejemplos: [
      'Ana',
      'Pedro Soto, de Inmobiliaria Sur',
      'Av. Providencia 1234, Providencia',
      'sábado 15 de noviembre',
      '11:00',
    ],
  },
  {
    nombre: 'asset_documento_revision',
    titulo: 'Documento para revisión',
    uso: 'Avisa que se le enviará un documento (contrato, acta, carta oferta…) para que lo revise; el PDF sale cuando responde.',
    categoria: 'UTILITY',
    idioma: 'es',
    cuerpo:
      'Hola {{1}}, te escribe {{2}}. Te envío {{3}} para tu revisión, correspondiente a la propiedad {{4}}. Léelo con calma y respóndeme por aquí si lo apruebas o si quieres hacer algún comentario o cambio.',
    variables: ['nombre', 'remitente', 'documento', 'propiedad'],
    ejemplos: [
      'Ana',
      'Pedro Soto, de Inmobiliaria Sur',
      'el contrato de arriendo (versión 1)',
      'Av. Providencia 1234, Providencia',
    ],
    botones: [{ tipo: 'QUICK_REPLY', texto: 'Enviar el documento' }],
  },
  {
    nombre: 'asset_recordatorio_visita_corredor',
    titulo: 'Recordatorio de visita al corredor',
    uso: 'Recuerda al corredor (en su celular vinculado) las visitas que tiene agendadas.',
    categoria: 'UTILITY',
    idioma: 'es',
    cuerpo:
      'Hola {{1}}, te recuerdo tu visita agendada para el {{2}} a las {{3}}. Propiedad: {{4}}. Interesado: {{5}}. Negocio: {{6}}. Que tengas una buena visita.',
    variables: ['nombre', 'fecha', 'hora', 'propiedad', 'interesado', 'negocio'],
    ejemplos: [
      'Pedro',
      'sábado 15 de noviembre',
      '11:00',
      'PF-1001 · Av. Providencia 1234',
      'Ana Pérez · +56 9 1111 2233',
      'NG-0042',
    ],
  },
  {
    nombre: 'asset_firma_documento',
    titulo: 'Aviso de firma al corredor',
    uso: 'Avisa al corredor que alguien firmó un documento que él envió (o que ya lo firmaron todos), aunque no haya escrito en 24 h.',
    categoria: 'UTILITY',
    idioma: 'es',
    cuerpo:
      'Hola {{1}}, hay novedades en la firma del documento «{{2}}»: {{3}}. Seguimiento: {{4}}\n\nMensaje automático de Asset.',
    variables: ['nombre', 'documento', 'estado_firma', 'seguimiento'],
    ejemplos: [
      'Pedro',
      'Orden de visita',
      'Ana Pérez firmó; han firmado 1 de 2',
      'https://cliente.portalfirma.cl/c?o=12345',
    ],
  },
  {
    nombre: 'asset_aprobacion_portal',
    titulo: 'Aprobación en Portal Inmobiliario',
    uso: 'Avisa al administrador que un corredor pidió publicar, actualizar, pausar, reactivar o finalizar un aviso en Portal Inmobiliario y espera su aprobación.',
    categoria: 'UTILITY',
    idioma: 'es',
    cuerpo:
      'Hola {{1}}, hay una solicitud en Asset que espera tu aprobación: {{2}} en Portal Inmobiliario. Apruébala o recházala en la ficha de la propiedad.',
    variables: ['nombre', 'solicitud'],
    ejemplos: ['Pedro', 'Ana Pérez pide publicar PF-7001 (venta)'],
  },
  {
    nombre: 'nuevo_lead_asignado',
    titulo: 'Nuevo lead asignado',
    uso: 'Avisa al corredor que se le asignó un lead; el botón abre el chat directo con el interesado.',
    categoria: 'UTILITY',
    idioma: 'es',
    cuerpo:
      'Hola {{1}}, tienes un nuevo lead asignado en Asset. Interesado: {{2}}. Celular: {{3}}. Correo: {{4}}. Busca: {{5}}. Propiedad: {{6}}. Canal: {{7}}. Toca el botón para escribirle directo.',
    variables: ['nombre', 'lead_nombre', 'lead_celular', 'lead_correo', 'lead_busca', 'propiedad', 'lead_canal'],
    ejemplos: [
      'Pedro',
      'Ana Pérez',
      '+56 9 1111 2233',
      'ana@correo.cl',
      'Arriendo depto 2D en Ñuñoa',
      'PF-1001 · Av. Providencia 1234',
      'Instagram',
    ],
    botones: [
      { tipo: 'URL', texto: 'Mensaje', ruta: '/whatsapp/lead/', variable: 'lead_enlace', ejemplo: 'a1b2c3d4e5f6a7b8' },
    ],
  },
  {
    nombre: 'asset_primer_contacto',
    titulo: 'Primer contacto',
    uso: 'El corredor le escribe por primera vez a un interesado: al responder se abre la conversación y sale su mensaje.',
    categoria: 'UTILITY',
    idioma: 'es',
    cuerpo: 'Hola {{1}}, te escribe {{2}} por {{3}}. Respóndeme este mensaje para continuar la conversación por aquí.',
    variables: ['nombre', 'remitente', 'motivo'],
    ejemplos: ['Ana', 'Pedro Soto, de Inmobiliaria Sur', 'tu consulta'],
    botones: [{ tipo: 'QUICK_REPLY', texto: 'Continuar' }],
  },
  {
    nombre: 'asset_solicitar_documentos',
    titulo: 'Solicitar documentos (evaluación de arriendo)',
    uso: 'Pide al arrendatario o al aval los documentos para evaluar el arriendo.',
    categoria: 'UTILITY',
    idioma: 'es',
    cuerpo:
      'Hola {{1}}, te escribe {{2}}. Para avanzar con la evaluación del arriendo de la propiedad {{3}}, necesito que me envíes por aquí tus documentos: cédula de identidad por ambos lados, últimas 3 liquidaciones de sueldo, contrato de trabajo, certificado de cotizaciones AFP y certificado Dicom. Puedes mandar fotos o PDF.',
    variables: ['nombre', 'remitente', 'propiedad'],
    ejemplos: ['Ana', 'Pedro Soto, de Inmobiliaria Sur', 'Av. Providencia 1234, Providencia'],
  },
];

export const plantillaDe = (nombre: string) => PLANTILLAS.find((p) => p.nombre === nombre);

/** «asset_x_v2» → { base: 'asset_x', version: 2 }; sin sufijo es la versión 1 */
export function versionDe(nombre: string) {
  const m = /^(.*)_v(\d+)$/.exec(nombre);
  return m ? { base: m[1], version: Number(m[2]) } : { base: nombre, version: 1 };
}
/** el nombre en Meta de la versión n (la 1 no lleva sufijo): Meta no deja reusar el nombre de una plantilla rechazada o borrada */
export const nombreVersion = (base: string, version: number) => (version <= 1 ? base : `${base}_v${version}`);

/**
 * La versión de una plantilla de Asset con la que se envía: la aprobada más nueva; si ninguna está aprobada, la más nueva
 * (para mostrar su estado). `lista` son las plantillas de la cuenta de la corredora.
 */
export function mejorVersion<T extends { nombre: string; estado: string }>(base: string, lista: T[]): T | null {
  const v = lista
    .map((x) => ({ x, ...versionDe(x.nombre) }))
    .filter((y) => y.base === base)
    .sort((a, b) => b.version - a.version);
  return v.find((y) => y.x.estado === 'APPROVED')?.x ?? v[0]?.x ?? null;
}

/** los componentes que Meta pide al crear una plantilla: cuerpo con ejemplos y botones (respuesta rápida o con enlace) */
export function construirComponentes(
  o: { cuerpo: string; ejemplos: string[]; botones?: BotonPlantilla[] },
  apiUrl: string,
) {
  const api = apiUrl.replace(/\/+$/, '');
  const componentes: Record<string, unknown>[] = [
    { type: 'BODY', text: o.cuerpo, ...(o.ejemplos.length ? { example: { body_text: [o.ejemplos] } } : {}) },
  ];
  if (o.botones?.length)
    componentes.push({
      type: 'BUTTONS',
      buttons: o.botones.map((b) =>
        b.tipo === 'URL'
          ? {
              type: 'URL',
              text: b.texto,
              url: `${api}${b.ruta ?? '/'}{{1}}`,
              example: [`${api}${b.ruta ?? '/'}${b.ejemplo ?? 'ejemplo'}`],
            }
          : { type: 'QUICK_REPLY', text: b.texto },
      ),
    });
  return componentes;
}

/** la plantilla como la pide Meta al crearla (para enviarla a revisión); `nombre` permite crear una versión nueva */
export function plantillaParaMeta(p: PlantillaCatalogo, apiUrl: string, nombre = p.nombre) {
  return { nombre, idioma: p.idioma, categoria: p.categoria, componentes: construirComponentes(p, apiUrl) };
}

/** una plantilla propia de la corredora (no es de Asset): se valida lo que Meta rechazaría de entrada */
export function validarPropia(o: { nombre: string; cuerpo: string; ejemplos: string[]; botones?: string[] }) {
  if (!/^[a-z0-9_]{1,60}$/.test(o.nombre))
    return 'El nombre solo puede llevar minúsculas, números y «_» (hasta 60 caracteres).';
  if (PLANTILLAS.some((p) => versionDe(o.nombre).base === p.nombre || o.nombre === p.nombre))
    return 'Ese nombre es de una plantilla de Asset.';
  const cuerpo = o.cuerpo.trim();
  if (cuerpo.length < 10 || cuerpo.length > 1024) return 'El texto debe tener entre 10 y 1024 caracteres.';
  const vars = [...cuerpo.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  const n = new Set(vars).size;
  if (vars.some((v) => v < 1 || v > n) || new Set(vars).size !== Math.max(0, ...vars))
    return 'Las variables van seguidas: {{1}}, {{2}}, {{3}}…';
  if (o.ejemplos.length !== n || o.ejemplos.some((e) => !e.trim()))
    return n ? `Escribe un ejemplo para cada una de las ${n} variables.` : 'Sin variables no se llevan ejemplos.';
  if (/^\{\{/.test(cuerpo) || /\}\}[.!?¡¿\s]*$/.test(cuerpo))
    return 'El texto no puede empezar ni terminar con una variable.';
  if ((o.botones?.length ?? 0) > 3) return 'Hasta 3 botones de respuesta rápida.';
  if (o.botones?.some((b) => !b.trim() || b.trim().length > 25)) return 'Cada botón lleva texto (hasta 25 caracteres).';
  return null;
}

/** los componentes para ENVIAR la plantilla con los campos que entrega Asset (por nombre, no por posición) */
export function componentesEnvio(p: PlantillaCatalogo, campos: Record<string, string | null | undefined>) {
  const v = (k: string) =>
    String(campos[k] ?? '')
      .replace(/\s+/g, ' ')
      .trim() || '-';
  const comp: Record<string, unknown>[] = [];
  if (p.variables.length)
    comp.push({ type: 'body', parameters: p.variables.map((k) => ({ type: 'text', text: v(k) })) });
  (p.botones ?? []).forEach((b, i) => {
    if (b.tipo === 'URL' && b.variable)
      comp.push({
        type: 'button',
        sub_type: 'url',
        index: String(i),
        parameters: [{ type: 'text', text: v(b.variable) }],
      });
  });
  return comp;
}
