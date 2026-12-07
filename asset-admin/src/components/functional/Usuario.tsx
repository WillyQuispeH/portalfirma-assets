"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSoporte } from "@/store/hooks/useSoporte.hook";
import { fechaHora, hace } from "@/utils/formato";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import VisorConversacion from "@/components/functional/VisorConversacion";
import IntegracionesUsuario from "@/components/functional/IntegracionesUsuario";
import { rutaReportar } from "@/utils/incidencias";
import type { TModuloInc } from "@/store/interfaces/soporte.interface";

type TTab = "conversaciones" | "whatsapp" | "acciones" | "integraciones";
const TABS: [TTab, string][] = [["conversaciones", "Conversaciones en la app"], ["whatsapp", "WhatsApp"], ["acciones", "Acciones del Agente"], ["integraciones", "Integraciones"]];

function Detalle() {
  const q = useSearchParams();
  const usuarioId = q.get("u") ?? "";
  const nombre = q.get("n") ?? "";
  const corredoraId = q.get("c") ?? "";
  const corredora = q.get("cn") ?? "";
  const tab = (q.get("t") as TTab) || "conversaciones";
  const cv = q.get("cv") ?? "";
  const base = `/usuario?u=${usuarioId}&n=${encodeURIComponent(nombre)}&c=${corredoraId}&cn=${encodeURIComponent(corredora)}`;
  const reportar = (d: { titulo?: string; modulo?: TModuloInc; enlace?: string }) =>
    rutaReportar({ ...d, corredoraId, corredora, usuarioId, usuario: nombre, enlace: d.enlace ?? `${base}&t=${tab}` });
  const { conversaciones, conversacion, hilos, acciones, onLoading, error, soporteConversaciones, soporteConversacion, soporteHilos, soporteAcciones, soporteIntegracionesUsuario } = useSoporte();

  /** vuelve a pedir lo de la pestaña abierta (y la conversación elegida, si hay) */
  const recargar = () => {
    if (!usuarioId) return;
    if (tab === "conversaciones") {
      void soporteConversaciones(usuarioId);
      if (cv) void soporteConversacion(usuarioId, cv);
    } else if (tab === "whatsapp") void soporteHilos(usuarioId);
    else if (tab === "integraciones") void soporteIntegracionesUsuario(usuarioId);
    else void soporteAcciones(usuarioId);
  };

  useEffect(() => {
    if (!usuarioId) return;
    if (tab === "conversaciones") void soporteConversaciones(usuarioId);
    else if (tab === "whatsapp") void soporteHilos(usuarioId);
    else if (tab === "acciones") void soporteAcciones(usuarioId);
  }, [usuarioId, tab, soporteConversaciones, soporteHilos, soporteAcciones]);
  useEffect(() => { if (usuarioId && cv && tab === "conversaciones") void soporteConversacion(usuarioId, cv); }, [usuarioId, cv, tab, soporteConversacion]);

  return (
    <section className="flex flex-col gap-4">
      <div>
        <p className="text-sm">
          <Link href="/" className="text-indigo-600 hover:underline dark:text-indigo-400">Corredoras</Link> /{" "}
          <Link href={`/usuarios?c=${corredoraId}&n=${encodeURIComponent(corredora)}`} className="text-indigo-600 hover:underline dark:text-indigo-400">{corredora}</Link> / {nombre}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold">{nombre}</h1>
          <div className="flex items-center gap-2">
          <Button label={onLoading ? "Recargando…" : "Recargar"} variant="secondary" disabled={onLoading} onClick={recargar} />
          <Link href={reportar({})} className="rounded-md bg-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-300 dark:bg-white/10 dark:text-gray-100 dark:hover:bg-white/20">Reportar un problema</Link>
          </div>
        </div>
      </div>

      <nav className="flex gap-1 border-b border-gray-200 dark:border-white/10">
        {TABS.map(([t, texto]) => (
          <Link key={t} href={`${base}&t=${t}`} className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t ? "border-indigo-600 text-indigo-700 dark:text-indigo-300" : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"}`}>{texto}</Link>
        ))}
      </nav>
      <ErrorMessage message={error} />

      {tab === "conversaciones" && (
        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          <div className="flex max-h-[75vh] flex-col gap-1 overflow-y-auto">
            {onLoading && !conversaciones.length ? <Spinner /> : null}
            {!onLoading && !conversaciones.length ? <p className="text-sm text-gray-500">Este usuario todavía no tiene conversaciones con el Agente en la app.</p> : null}
            {conversaciones.map((c) => (
              <Link key={c.id} href={`${base}&t=conversaciones&cv=${encodeURIComponent(c.id)}`} className={`rounded-lg border p-3 text-sm hover:bg-gray-50 dark:hover:bg-white/5 ${cv === c.id ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40" : "border-gray-200 dark:border-white/10"}`}>
                <div className="flex items-center justify-between gap-2"><b className="truncate">{c.titulo || "Sin título"}</b>{c.canal === "whatsapp" ? <Badge tono="verde">WhatsApp</Badge> : null}</div>
                <p className="mt-0.5 line-clamp-2 text-xs text-gray-500">{c.ultimo}</p>
                <p className="mt-1 text-xs text-gray-400">{c.mensajes} mensajes · {hace(c.actualizado)}</p>
              </Link>
            ))}
          </div>
          <div className="min-w-0 rounded-lg border border-gray-200 p-4 dark:border-white/10">
            {cv && conversacion?.id === cv ? <>
              <div className="mb-3 flex justify-end"><Link href={reportar({ titulo: `Problema en la conversación «${conversacion.titulo || "sin título"}»`, modulo: "conversacion", enlace: `${base}&t=conversaciones&cv=${encodeURIComponent(cv)}` })} className="rounded-md bg-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-900 hover:bg-gray-300 dark:bg-white/10 dark:text-gray-100 dark:hover:bg-white/20">Reportar esta conversación</Link></div>
              <VisorConversacion conversacion={conversacion} />
            </> : <p className="text-sm text-gray-500">{cv ? <Spinner /> : "Elige una conversación para leerla."}</p>}
          </div>
        </div>
      )}

      {tab === "whatsapp" && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-500">Lo que habló con cada asistente por WhatsApp{hilos?.telefono ? ` (${hilos.telefono})` : ""}. Se guardan los últimos mensajes de cada uno.</p>
          {onLoading && !hilos ? <Spinner /> : null}
          {hilos && !hilos.hilos.length && !hilos.sinResponder?.length ? <p className="text-sm text-gray-500">No hay conversaciones por WhatsApp guardadas.</p> : null}
          {hilos?.sinResponder?.length ? (
            <div className="rounded-lg border border-amber-300 p-4 dark:border-amber-500/40">
              <h2 className="mb-1 text-base font-semibold">Sin respuesta</h2>
              <p className="mb-3 text-xs text-gray-500">Mensajes que el equipo no alcanzó a responder.</p>
              <div className="flex flex-col gap-2">
                {hilos.sinResponder.map((m, n) => (
                  <div key={n} className="ml-auto max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-emerald-600 px-3.5 py-2 text-sm text-white">{m.texto}<div className="mt-1 text-right text-[11px] text-emerald-100">{fechaHora(m.t)}</div></div>
                ))}
              </div>
            </div>
          ) : null}
          {hilos?.hilos.map((h) => (
            <div key={h.asistente} className="rounded-lg border border-gray-200 p-4 dark:border-white/10">
              <h2 className="mb-3 text-base font-semibold capitalize">{h.asistente}</h2>
              <div className="flex flex-col gap-2">
                {h.mensajes.map((m, n) => (
                  <div key={n} className={m.role === "user" ? "ml-auto max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-emerald-600 px-3.5 py-2 text-sm text-white" : "mr-auto max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-bl-sm bg-gray-100 px-3.5 py-2 text-sm dark:bg-white/10"}>{m.content}</div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "integraciones" && <IntegracionesUsuario usuarioId={usuarioId} />}

      {tab === "acciones" && (
        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
          {onLoading && !acciones.length ? <div className="p-4"><Spinner /></div> : null}
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5"><tr><th className="p-3">Cuándo</th><th className="p-3">Canal</th><th className="p-3">Herramienta</th><th className="p-3">Resultado</th><th className="p-3">Detalle</th><th className="p-3" /></tr></thead>
            <tbody>
              {acciones.map((a, n) => (
                <tr key={n} className="border-t border-gray-100 align-top dark:border-white/5">
                  <td className="whitespace-nowrap p-3">{fechaHora(a.t)}</td>
                  <td className="p-3"><Badge tono={a.canal === "whatsapp" ? "verde" : "gris"}>{a.canal}</Badge></td>
                  <td className="p-3 font-mono text-xs">{a.herramienta}</td>
                  <td className="p-3">{a.ok ? <Badge tono="verde">ok</Badge> : <Badge tono="rojo">falló</Badge>}</td>
                  <td className="p-3 text-xs text-gray-600 dark:text-gray-400">{a.resumen}</td>
                  <td className="p-3 text-right">{!a.ok ? <Link href={reportar({ titulo: `Falló ${a.herramienta}${a.accion ? ` (${a.accion})` : ""}`, modulo: "agente" })} className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">Reportar</Link> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!onLoading && !acciones.length ? <p className="p-4 text-sm text-gray-500">El Agente no ha registrado acciones de este usuario.</p> : null}
        </div>
      )}
    </section>
  );
}

export default function Usuario() {
  return <Suspense fallback={<Spinner />}><Detalle /></Suspense>;
}
