"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useIncidencias } from "@/store/hooks/useIncidencias.hook";
import { useAuth } from "@/store/hooks/useAuth.hook";
import { fechaHora, hace } from "@/utils/formato";
import { ESTADOS, MODULOS, PRIORIDADES, TONO_ESTADO, TONO_PRIORIDAD, estadoTxt, moduloTxt, prioridadTxt } from "@/utils/incidencias";
import type { TEstadoInc, TModuloInc, TPrioridadInc } from "@/store/interfaces/soporte.interface";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Select from "@/components/ui/Select";
import Textarea from "@/components/ui/Textarea";

function Detalle() {
  const id = Number(useSearchParams().get("id"));
  const { usuario } = useAuth();
  const { detalle: d, onLoading, onSaving, error, incidenciasVer, incidenciasCambiar, incidenciasAnotar } = useIncidencias();
  const [nota, setNota] = useState("");

  useEffect(() => { if (id > 0) void incidenciasVer(id); }, [id, incidenciasVer]);

  if (!(id > 0)) return <p className="text-sm text-gray-500">Falta el número de la incidencia.</p>;
  if (!d || d.id !== id) return error ? <ErrorMessage message={error} /> : <Spinner />;

  const miCorreo = usuario?.email?.toLowerCase() ?? "";
  const suya = d.responsable === miCorreo;
  const agregarNota = async () => { if (nota.trim() && (await incidenciasAnotar(d.id, nota.trim()))) setNota(""); };

  return (
    <section className="flex flex-col gap-4">
      <div>
        <p className="text-sm"><Link href="/incidencias" className="text-indigo-600 hover:underline dark:text-indigo-400">Incidencias</Link> / INC-{d.id}</p>
        <h1 className="text-2xl font-bold">{d.titulo}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <Badge tono={TONO_ESTADO[d.estado]}>{estadoTxt(d.estado)}</Badge>
          <Badge tono={TONO_PRIORIDAD[d.prioridad]}>{prioridadTxt(d.prioridad)}</Badge>
          <Badge>{moduloTxt(d.modulo)}</Badge>
          {d.origen === "automatica" ? <Badge tono="indigo">Automática</Badge> : null}
          <span className="text-xs text-gray-500">Creada {fechaHora(d.creada)} por {d.creadaPor}{d.resuelta ? ` · resuelta ${fechaHora(d.resuelta)}` : ""}</span>
        </div>
      </div>
      <ErrorMessage message={error} />

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="rounded-lg border border-gray-200 p-4 dark:border-white/10">
            <p className="whitespace-pre-wrap text-sm">{d.descripcion || <span className="text-gray-400">Sin detalle.</span>}</p>
            {d.usuario || d.corredora || d.enlace ? (
              <p className="mt-3 border-t border-gray-100 pt-3 text-sm dark:border-white/5">
                {d.usuario ? <b>{d.usuario}</b> : null}{d.corredora ? <span className="text-gray-500">{d.usuario ? " · " : ""}{d.corredora}</span> : null}
                {d.enlace ? <>{d.usuario || d.corredora ? " · " : ""}<Link href={d.enlace} className="text-indigo-600 hover:underline dark:text-indigo-400">ver lo que falló</Link></> : null}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="text-base font-semibold">Seguimiento</h2>
            {d.notas.map((n) => n.sistema ? (
              <p key={n.id} className="px-1 text-xs italic text-gray-500">{n.autor} · {n.texto} · <span title={fechaHora(n.creada)}>{hace(n.creada)}</span></p>
            ) : (
              <div key={n.id} className="rounded-lg border border-gray-200 p-3 dark:border-white/10">
                <p className="whitespace-pre-wrap text-sm">{n.texto}</p>
                <p className="mt-1 text-xs text-gray-500">{n.autor} · <span title={fechaHora(n.creada)}>{hace(n.creada)}</span></p>
              </div>
            ))}
            <Textarea id="nota" label="Agregar una nota" placeholder="Qué encontraste, qué hiciste o qué falta." maxLength={5000} value={nota} onChange={(e) => setNota(e.target.value)} />
            <div className="flex justify-end"><Button label={onSaving ? "Guardando…" : "Agregar nota"} disabled={onSaving || !nota.trim()} onClick={agregarNota} /></div>
          </div>
        </div>

        <aside className="flex flex-col gap-3 self-start rounded-lg border border-gray-200 p-4 dark:border-white/10">
          <Select id="estado" label="Estado" value={d.estado} disabled={onSaving || onLoading} onChange={(e) => void incidenciasCambiar(d.id, { estado: e.target.value as TEstadoInc })} opciones={ESTADOS} />
          <Select id="prioridad" label="Prioridad" value={d.prioridad} disabled={onSaving} onChange={(e) => void incidenciasCambiar(d.id, { prioridad: e.target.value as TPrioridadInc })} opciones={PRIORIDADES} />
          <Select id="modulo" label="Módulo" value={d.modulo} disabled={onSaving} onChange={(e) => void incidenciasCambiar(d.id, { modulo: e.target.value as TModuloInc })} opciones={MODULOS} />
          <div className="text-sm">
            <p className="font-medium">Responsable</p>
            <p className="mb-2 text-gray-600 dark:text-gray-400">{d.responsable ?? "Sin asignar"}</p>
            <div className="flex justify-end gap-2">
              {d.responsable ? <Button label="Quitar" variant="secondary" disabled={onSaving} onClick={() => void incidenciasCambiar(d.id, { responsable: null })} /> : null}
              {!suya ? <Button label="Tomarla yo" variant="secondary" disabled={onSaving || !miCorreo} onClick={() => void incidenciasCambiar(d.id, { responsable: miCorreo, ...(d.estado === "nueva" ? { estado: "en_curso" as const } : {}) })} /> : null}
            </div>
          </div>
          {d.estado !== "resuelta" ? <div className="flex justify-end"><Button label="Marcar como resuelta" disabled={onSaving} onClick={() => void incidenciasCambiar(d.id, { estado: "resuelta" })} /></div> : null}
        </aside>
      </div>
    </section>
  );
}

export default function IncidenciaDetalle() {
  return <Suspense fallback={<Spinner />}><Detalle /></Suspense>;
}
