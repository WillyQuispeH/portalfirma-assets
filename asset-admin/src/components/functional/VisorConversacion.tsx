"use client";

import type { IConversacion, IItemConversacion } from "@/store/interfaces/soporte.interface";
import { fechaHora } from "@/utils/formato";

/** una línea de la conversación del Agente, como la vio el usuario */
function Linea({ i }: { i: IItemConversacion }) {
  if (i.k === "user")
    return <div className="ml-auto max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-indigo-600 px-3.5 py-2 text-sm text-white">{i.text}</div>;
  if (i.k === "bot")
    return <div className="mr-auto max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-bl-sm bg-gray-100 px-3.5 py-2 text-sm dark:bg-white/10">{i.text}</div>;
  if (i.k === "tool")
    return (
      <div className="mr-auto rounded-md border border-dashed border-gray-300 px-3 py-1.5 text-xs text-gray-600 dark:border-white/20 dark:text-gray-400">
        🔧 <b>{i.name}</b> {i.estado ? `· ${i.estado}` : ""} {i.resumen ? `· ${i.resumen}` : ""}
      </div>
    );
  if (i.k === "confirm")
    return (
      <div className="mr-auto rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
        Confirmación pedida: <b>{i.hecho === "si" ? "aceptó" : i.hecho === "no" ? "canceló" : "sin responder"}</b> {i.titulo ? `· ${i.titulo}` : ""}
      </div>
    );
  if (i.k === "error")
    return <div className="mr-auto rounded-md bg-red-50 px-3 py-1.5 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">⚠️ {i.text}</div>;
  if (i.k === "nota" || i.k === "hecho")
    return <div className="mr-auto px-1 text-xs italic text-gray-500">{i.text}</div>;
  return null; // sugerencias, tarjetas y esperas: no son parte de lo conversado
}

export default function VisorConversacion({ conversacion }: { conversacion: IConversacion }) {
  const lineas = conversacion.items.filter((i) => ["user", "bot", "tool", "confirm", "error", "nota", "hecho"].includes(i.k));
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-semibold">{conversacion.titulo || "Conversación"}</h2>
        <p className="text-xs text-gray-500">Empezó {fechaHora(conversacion.creado)} · última actividad {fechaHora(conversacion.actualizado)}</p>
        {conversacion.resumen ? <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{conversacion.resumen}</p> : null}
      </div>
      <div className="flex flex-col gap-2">
        {lineas.length ? lineas.map((i, n) => <Linea key={n} i={i} />) : <p className="text-sm text-gray-500">La conversación está vacía.</p>}
      </div>
    </div>
  );
}
