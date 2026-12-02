import type { TEstadoInc, TModuloInc, TPrioridadInc } from "@/store/interfaces/soporte.interface";

export const MODULOS: [TModuloInc, string][] = [
  ["conversacion", "Conversación"],
  ["agente", "Agente"],
  ["whatsapp", "WhatsApp"],
  ["persona", "Persona"],
  ["negocio", "Negocio"],
  ["propiedad", "Propiedad"],
  ["plantilla", "Plantilla"],
  ["documento", "Documento"],
  ["usuario", "Usuario"],
  ["otro", "Otro"],
];
export const ESTADOS: [TEstadoInc, string][] = [["nueva", "Nueva"], ["en_curso", "En curso"], ["resuelta", "Resuelta"]];
export const PRIORIDADES: [TPrioridadInc, string][] = [["baja", "Baja"], ["media", "Media"], ["alta", "Alta"], ["urgente", "Urgente"]];

export const moduloTxt = (m: string) => MODULOS.find(([k]) => k === m)?.[1] ?? m;
export const estadoTxt = (e: string) => ESTADOS.find(([k]) => k === e)?.[1] ?? e;
export const prioridadTxt = (p: string) => PRIORIDADES.find(([k]) => k === p)?.[1] ?? p;

export const TONO_ESTADO = { nueva: "rojo", en_curso: "amarillo", resuelta: "verde" } as const;
export const TONO_PRIORIDAD = { baja: "gris", media: "indigo", alta: "amarillo", urgente: "rojo" } as const;

/** la ruta para reportar un problema con lo ya completado (el formulario lee estos datos de la dirección) */
export function rutaReportar(d: { titulo?: string; modulo?: TModuloInc; corredoraId?: string; corredora?: string; usuarioId?: string; usuario?: string; enlace?: string }): string {
  const p = new URLSearchParams();
  if (d.titulo) p.set("titulo", d.titulo);
  if (d.modulo) p.set("modulo", d.modulo);
  if (d.corredoraId) p.set("c", d.corredoraId);
  if (d.corredora) p.set("cn", d.corredora);
  if (d.usuarioId) p.set("u", d.usuarioId);
  if (d.usuario) p.set("un", d.usuario);
  if (d.enlace) p.set("enlace", d.enlace);
  return `/incidencias/nueva?${p.toString()}`;
}
