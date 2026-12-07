// Llamadas a la API de Asset (rutas /v1/notary/<token>), por el reenvío de Next en /api-asset.
export const BASE = "/api-asset/notary";

export interface Version {
  n: number;
  autor: "corredor" | "notaria";
  autorNombre: string;
  comentario: string | null;
  nombre: string;
  tieneWord: boolean;
  creadoEn: string;
}

export interface Revision {
  titulo: string;
  documento: string;
  estado: "abierta" | "final" | "anulada";
  corredora: string;
  corredor: { nombre: string; email: string };
  notaria: string;
  expiraEn: string;
  versionFinal: number | null;
  aprobadaNotaria: number | null;
  versiones: Version[];
}

export class ErrorApi extends Error {
  constructor(
    public status: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

export async function llamar<T>(ruta: string, cuerpo?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(BASE + ruta, {
      method: cuerpo === undefined ? "GET" : "POST",
      headers: cuerpo === undefined ? undefined : { "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      cache: "no-store",
    });
  } catch {
    throw new ErrorApi(0, "No hay conexión. Revisa tu internet y vuelve a intentarlo.");
  }
  const j = (await r.json().catch(() => null)) as { message?: string | string[] } | null;
  if (!r.ok) {
    const m = Array.isArray(j?.message) ? j.message.join(". ") : j?.message;
    if (r.status === 429) throw new ErrorApi(429, "Demasiados intentos seguidos. Espera un minuto y vuelve a intentarlo.");
    if (r.status === 413) throw new ErrorApi(413, "El archivo es demasiado grande (máximo 20 MB).");
    throw new ErrorApi(r.status, m || "Algo falló. Vuelve a intentarlo en unos minutos.");
  }
  return j as T;
}

/** el archivo en base64 (sin el prefijo data:) */
export function aBase64(f: File): Promise<string> {
  return new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(String(lector.result).split(",")[1] ?? "");
    lector.onerror = () => mal(new Error("No se pudo leer el archivo."));
    lector.readAsDataURL(f);
  });
}

export const DOCUMENTOS: Record<string, string> = {
  mandato_venta: "Mandato de venta",
  mandato_arriendo: "Mandato de arriendo",
  carta_oferta: "Carta oferta",
  promesa: "Promesa de compraventa",
  contrato_arriendo: "Contrato de arriendo",
  escritura: "Escritura de compraventa",
  acta_entrega: "Acta de entrega",
  otro: "Documento",
};

export const fecha = (s: string) =>
  new Date(s).toLocaleString("es-CL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const dia = (s: string) => new Date(s).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" });
