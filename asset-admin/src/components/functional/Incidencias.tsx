"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useIncidencias } from "@/store/hooks/useIncidencias.hook";
import { hace, fechaHora } from "@/utils/formato";
import { ESTADOS, MODULOS, moduloTxt, prioridadTxt, estadoTxt, TONO_ESTADO, TONO_PRIORIDAD } from "@/utils/incidencias";
import type { IIncidenciasFiltro } from "@/store/interfaces/soporte.interface";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import Select from "@/components/ui/Select";
import InputText from "@/components/ui/InputText";

const PESTANAS: [IIncidenciasFiltro["estado"], string][] = [["abiertas", "Abiertas"], ...ESTADOS, ["todas", "Todas"]];

export default function Incidencias() {
  const { lista, onLoading, error, incidenciasListar } = useIncidencias();
  const [estado, setEstado] = useState<IIncidenciasFiltro["estado"]>("abiertas");
  const [modulo, setModulo] = useState("");
  const [mias, setMias] = useState(false);
  const [q, setQ] = useState("");

  // al buscar se espera un instante para no llamar a la API en cada letra
  useEffect(() => {
    const t = setTimeout(() => void incidenciasListar({ estado, modulo: modulo as IIncidenciasFiltro["modulo"], responsable: mias ? "yo" : "", q }), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [estado, modulo, mias, q, incidenciasListar]);

  const c = lista.conteo;
  const cuenta = (e: IIncidenciasFiltro["estado"]) =>
    e === "abiertas" ? c.nueva + c.en_curso : e === "todas" ? c.nueva + c.en_curso + c.resuelta : c[e];

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Incidencias</h1>
          <p className="text-sm text-gray-500">Los problemas que reportan las corredoras y sus usuarios, y quién los está resolviendo.</p>
        </div>
        <Link href="/incidencias/nueva" className="rounded-md bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-500">Nueva incidencia</Link>
      </div>

      <nav className="flex flex-wrap gap-1 border-b border-gray-200 dark:border-white/10">
        {PESTANAS.map(([e, texto]) => (
          <button
            key={e}
            type="button"
            onClick={() => setEstado(e)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${estado === e ? "border-indigo-600 text-indigo-700 dark:text-indigo-300" : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"}`}
          >
            {texto} <span className="ml-1 text-xs text-gray-400">{cuenta(e)}</span>
          </button>
        ))}
      </nav>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1"><InputText id="q" label="Buscar" placeholder="Título, corredora, usuario o INC-12" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Select id="modulo" label="Módulo" value={modulo} onChange={(e) => setModulo(e.target.value)} opciones={[["", "Todos"], ...MODULOS]} />
        <label className="flex items-center gap-2 pb-2 text-sm font-medium"><input type="checkbox" checked={mias} onChange={(e) => setMias(e.target.checked)} /> Solo las mías</label>
      </div>

      <ErrorMessage message={error} />
      {onLoading && !lista.items.length ? <Spinner /> : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5">
              <tr><th className="p-3">N°</th><th className="p-3">Incidencia</th><th className="p-3">Quién</th><th className="p-3">Estado</th><th className="p-3">Prioridad</th><th className="p-3">Responsable</th><th className="p-3">Actualizada</th></tr>
            </thead>
            <tbody>
              {lista.items.map((i) => (
                <tr key={i.id} className="border-t border-gray-100 align-top hover:bg-gray-50 dark:border-white/5 dark:hover:bg-white/5">
                  <td className="whitespace-nowrap p-3 font-mono text-xs text-gray-500">INC-{i.id}</td>
                  <td className="p-3">
                    <Link className="font-medium text-indigo-600 hover:underline dark:text-indigo-400" href={`/incidencia?id=${i.id}`}>{i.titulo}</Link>
                    <div className="mt-0.5 flex gap-1"><Badge>{moduloTxt(i.modulo)}</Badge>{i.origen === "automatica" ? <Badge tono="indigo">Automática</Badge> : null}</div>
                  </td>
                  <td className="p-3">{i.usuario || <span className="text-gray-400">—</span>}<div className="text-xs text-gray-500">{i.corredora}</div></td>
                  <td className="p-3"><Badge tono={TONO_ESTADO[i.estado]}>{estadoTxt(i.estado)}</Badge></td>
                  <td className="p-3"><Badge tono={TONO_PRIORIDAD[i.prioridad]}>{prioridadTxt(i.prioridad)}</Badge></td>
                  <td className="p-3 text-xs">{i.responsable ?? <span className="text-gray-400">Sin asignar</span>}</td>
                  <td className="whitespace-nowrap p-3" title={fechaHora(i.actualizada)}>{hace(i.actualizada)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!onLoading && !lista.items.length ? <p className="p-4 text-sm text-gray-500">No hay incidencias con estos filtros.</p> : null}
        </div>
      )}
    </section>
  );
}
