"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { hace, fechaHora } from "@/utils/formato";
import CorredoraNav from "@/components/layout/CorredoraNav";
import IrACorredoras from "@/components/layout/IrACorredoras";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import InputText from "@/components/ui/InputText";
import Select from "@/components/ui/Select";

const TONO = { abierto: "indigo", ganado: "verde", perdido: "gris" } as const;

function Lista({ corredoraId, nombre }: { corredoraId: string; nombre: string }) {
  const { negocios, onLoading, error, adminNegocios } = useAdmin();
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState("todos");
  const [pagina, setPagina] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => void adminNegocios(corredoraId, q, estado, pagina), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [corredoraId, q, estado, pagina, adminNegocios]);

  const base = `c=${corredoraId}&n=${encodeURIComponent(nombre)}`;
  const paginas = Math.max(1, Math.ceil(negocios.total / negocios.porPagina));
  return (
    <section className="flex flex-col gap-4">
      <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="negocios" titulo={`Negocios de ${nombre}`} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1"><InputText id="q" label="Buscar" placeholder="NG-012, cliente o propiedad" value={q} onChange={(e) => { setQ(e.target.value); setPagina(0); }} /></div>
        <Select id="estado" label="Estado" value={estado} onChange={(e) => { setEstado(e.target.value); setPagina(0); }} opciones={[["todos", "Todos"], ["abierto", "Abiertos"], ["ganado", "Ganados"], ["perdido", "Perdidos"]]} />
      </div>
      <ErrorMessage message={error} />
      {onLoading && !negocios.items.length ? <Spinner /> : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5"><tr><th className="p-3">Negocio</th><th className="p-3">Cliente</th><th className="p-3">Propiedad</th><th className="p-3">Corredor</th><th className="p-3">Etapa</th><th className="p-3">Actualizado</th></tr></thead>
            <tbody>
              {negocios.items.map((n) => (
                <tr key={n.id} className="border-t border-gray-100 align-top hover:bg-gray-50 dark:border-white/5 dark:hover:bg-white/5">
                  <td className="p-3"><Link className="font-medium text-indigo-600 hover:underline dark:text-indigo-400" href={`/negocio?${base}&id=${encodeURIComponent(n.id)}`}>{n.codigo || "Sin código"}</Link><div className="text-xs capitalize text-gray-500">{n.tipo}</div></td>
                  <td className="p-3">{n.cliente || <span className="text-gray-400">—</span>}</td>
                  <td className="p-3 text-xs">{n.propiedad || <span className="text-gray-400">—</span>}</td>
                  <td className="p-3 text-xs">{n.corredor || <span className="text-gray-400">—</span>}</td>
                  <td className="p-3">{n.etapa} <Badge tono={TONO[n.estado as keyof typeof TONO] ?? "gris"}>{n.estado}</Badge>{n.proximaFecha ? <div className="text-xs text-gray-500">próxima: {n.proximaFecha}</div> : null}</td>
                  <td className="whitespace-nowrap p-3" title={fechaHora(n.actualizado)}>{hace(n.actualizado)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!onLoading && !negocios.items.length ? <p className="p-4 text-sm text-gray-500">No hay negocios con estos filtros.</p> : null}
        </div>
      )}
      <div className="flex items-center justify-between text-sm text-gray-500">
        <span>{negocios.total} negocios</span>
        {paginas > 1 ? (
          <span className="flex items-center gap-2">
            <button type="button" disabled={pagina === 0} onClick={() => setPagina(pagina - 1)} className="rounded-md px-2 py-1 hover:bg-gray-100 disabled:opacity-40 dark:hover:bg-white/10">‹ Anterior</button>
            Página {pagina + 1} de {paginas}
            <button type="button" disabled={pagina + 1 >= paginas} onClick={() => setPagina(pagina + 1)} className="rounded-md px-2 py-1 hover:bg-gray-100 disabled:opacity-40 dark:hover:bg-white/10">Siguiente ›</button>
          </span>
        ) : null}
      </div>
    </section>
  );
}

function Raiz() {
  const q = useSearchParams();
  const c = q.get("c") ?? "";
  return c ? <Lista corredoraId={c} nombre={q.get("n") ?? ""} /> : <IrACorredoras />;
}

export default function Negocios() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
