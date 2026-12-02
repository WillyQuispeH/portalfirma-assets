// Firmas HMAC: la que pone Meta en cada webhook, el signed_request de sus avisos (borrar datos, desautorizar) y la que
// este servicio pone en cada evento que envía a la API. Funciones puras (se prueban sin red).
import { createHmac, timingSafeEqual } from 'crypto';

const igualSeguro = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** ¿La cabecera X-Hub-Signature-256 («sha256=<hex>») corresponde al cuerpo crudo firmado con el secreto de la app? */
export function firmaMetaValida(cuerpo: Buffer, cabecera: string | undefined, secretoApp: string): boolean {
  if (!cabecera?.startsWith('sha256=') || !secretoApp) return false;
  const esperado = createHmac('sha256', secretoApp).update(cuerpo).digest('hex');
  return igualSeguro(cabecera.slice(7).toLowerCase(), esperado);
}

/** Lee y verifica un signed_request de Meta («<firma>.<datos>», base64url, HMAC-SHA256). null si no es válido. */
export function leerSignedRequest(sr: string | undefined, secretoApp: string): Record<string, unknown> | null {
  if (!sr || !secretoApp) return null;
  const [firma, datos] = sr.split('.');
  if (!firma || !datos) return null;
  const esperado = createHmac('sha256', secretoApp).update(datos).digest('base64url');
  if (!igualSeguro(firma.replace(/=+$/, ''), esperado)) return null;
  try {
    const json = JSON.parse(Buffer.from(datos, 'base64url').toString('utf8')) as Record<string, unknown>;
    return typeof json.algorithm === 'string' && json.algorithm.toUpperCase() === 'HMAC-SHA256' ? json : null;
  } catch {
    return null;
  }
}

/** Firma de un evento para la API: cabecera «t=<segundos>,v1=<hex de HMAC(t + "." + cuerpo)>». */
export function firmarEvento(cuerpo: string, secreto: string, t = Math.floor(Date.now() / 1000)): string {
  const v1 = createHmac('sha256', secreto).update(`${t}.${cuerpo}`).digest('hex');
  return `t=${t},v1=${v1}`;
}

/** La API usa esto para comprobar un evento (mismo cálculo; rechaza firmas de más de 5 minutos). */
export function eventoValido(
  cuerpo: string,
  cabecera: string | undefined,
  secreto: string,
  ahora = Date.now(),
): boolean {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(cabecera ?? '');
  if (!m) return false;
  const t = Number(m[1]);
  if (Math.abs(ahora / 1000 - t) > 300) return false;
  return igualSeguro(firmarEvento(cuerpo, secreto, t), cabecera!);
}

/** el id de la persona dentro de un signed_request ya verificado (vacío si no viene) */
export const usuarioDe = (sr: Record<string, unknown> | null): string => {
  const v = sr?.user_id;
  return typeof v === 'string' || typeof v === 'number' ? String(v) : '';
};
