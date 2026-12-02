// Variables de entorno de asset-channels, validadas al arrancar: si falta una o es inválida, el servicio no parte y dice cuál.
// Archivo según NODE_ENV: .env (desarrollo) o .env.production. Ninguno se sube a git.
// Las de Meta son opcionales: sin ellas el servicio arranca igual y lo de Meta responde «no configurado».
import { z } from 'zod';

const sinBarra = (u: string) => u.replace(/\/+$/, '');
const opcional = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined);

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3010),
  DATABASE_URL: z.string().startsWith('postgresql://', 'debe empezar con postgresql://'),
  /** llave AES-256 de los tokens de Meta (32 bytes en base64). Distinta de la de la API: cada servicio cifra lo suyo */
  CLAVE_CIFRADO: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'deben ser 32 bytes en base64 (crypto.randomBytes(32))'),
  /** dirección pública de este servicio (sin /v1): Meta vuelve a <esta>/v1/meta/... y manda los webhooks aquí */
  URL_PUBLICA: z.url().transform(sinBarra),
  /** clave que la API usa para llamar a /v1/interno/* (cabecera Authorization: Bearer …) */
  CLAVE_INTERNA: z.string().min(32, 'debe tener al menos 32 caracteres'),
  /** dónde la API recibe los eventos (mensajes, leads, conexiones). Vacío = se guardan y no se envían */
  API_EVENTOS_URL: z
    .url()
    .transform(sinBarra)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  /** con esta clave se firma (HMAC-SHA256) cada evento que se envía a la API */
  EVENTOS_SECRETO: z.string().min(32, 'debe tener al menos 32 caracteres').optional(),
  /** cada cuántos segundos se envían los eventos pendientes a la API (0 = no se envían) */
  EVENTOS_CADA_SEG: z.coerce.number().int().min(0).max(3600).default(5),

  // ---------------------------------------------------------------- Meta
  META_APP_ID: opcional,
  META_APP_SECRET: opcional,
  /** configuración de «Facebook Login for Business» para páginas, Messenger, Instagram y Lead Ads */
  META_CONFIG_ID_FACEBOOK: opcional,
  /** configuración del registro insertado (Embedded Signup) de WhatsApp */
  META_CONFIG_ID_WHATSAPP: opcional,
  /** configuración de inicio de sesión (token de usuario) con permisos de WhatsApp: conecta una cuenta YA creada, sin registro insertado */
  META_CONFIG_ID_WHATSAPP_LOGIN: opcional,
  /** texto que Meta repite al verificar el webhook (se inventa y se pega igual en el panel de la app) */
  META_WEBHOOK_TOKEN: opcional,
  META_GRAPH_VERSION: z
    .string()
    .regex(/^v\d+\.\d+$/, 'formato vNN.N')
    .default('v24.0'),
  /** solo fuera de producción: otras direcciones de Meta (las pruebas levantan una falsa) */
  META_GRAPH_URL: opcional,
  META_DIALOGO_URL: opcional,
});

export type Env = z.infer<typeof esquema>;

export function validarEnv(crudo: Record<string, unknown>): Env {
  const r = esquema.safeParse(crudo);
  if (!r.success) {
    const detalle = r.error.issues.map((i) => `  · ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuración inválida (revisa tu archivo .env):\n${detalle}`);
  }
  return r.data;
}

export const archivoEnv = () => (process.env.NODE_ENV === 'production' ? '.env.production' : '.env');
