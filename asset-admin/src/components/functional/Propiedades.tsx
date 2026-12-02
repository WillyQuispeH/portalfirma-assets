"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { hace, fechaHora } from "@/utils/formato";
import { estadoProp, precio, tipoProp, tonoProp } from "@/utils/propiedades";
import CorredoraNav from "@/components/layout/CorredoraNav";
import IrACorredoras from "@/components/layout/IrACorredoras";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import InputText from "@/components/ui/InputText";
import Select from "@/components/ui/Select";

/** la cartera de una corredora (corredoraId) o de todas (corredoraId vacío) */
function Lista({ corredoraId, nombre }: { corredoraId: string; nombre: string }) {
  const { propiedades: guardadas, onLoading, error, adminPropiedades } = useAdmin();
  const propiedades = guardadas ?? { total: 0, porPagina: 100, items: [] };
  const [q, setQ] = useState("");
  const [operacion, setOperacion] = useState("todas");
  const [archivadas, setArchivadas] = useState(false);
  const [pagina, setPagina] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => void adminPropiedades(corredoraId, q, operacion, archivadas, pagina), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [corredoraId, q, operacion, archivadas, pagina, adminPropiedades]);

  const todas = !corredoraId;
  const paginas = Math.max(1, Math.ceil(propiedades.total / propiedades.porPagina));
  return (
    <section className="flex flex-col gap-4">
      {todas ? (
        <div>
          <h1 className="text-2xl font-bold">Propiedades</h1>
          <p className="text-sm text-gray-500">La cartera de todas las corredoras.</p>
        </div>
      ) : <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="propiedades" titulo={`Propiedades de ${nombre}`} />}

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1"><InputText id="q" label="Buscar" placeholder="Código, título, dirección o comuna" value={q} onChange={(e) => { setQ(e.target.value); setPagina(0); }} /></div>
        <Select id="operacion" label="Operación" value={operacion} onChange={(e) => { setOperacion(e.target.value); setPagina(0); }} opciones={[["todas", "Todas"], ["venta", "Venta"], ["arriendo", "Arriendo"]]} />
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={archivadas} onChange={(e) => { setArchivadas(e.target.checked); setPagina(0); }} /> Ver archivadas</label>
      </div>
      <ErrorMessage message={error} />
      {onLoading && !propiedades.items.length ? <Spinner /> : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5">
              <tr>{todas ? <th className="p-3">Corredora</th> : null}<th className="p-3">Propiedad</th><th className="p-3">Venta</th><th className="p-3">Arriendo</th><th className="p-3">Captador</th><th className="p-3">Relacionado</th><th className="p-3">Actualizada</th></tr>
            </thead>
            <tbody>
              {propiedades.items.map((p) => {
                const base = `c=${p.corredoraId}&n=${encodeURIComponent(p.corredora)}`;
                return (
                  <tr key={p.id} className="border-t border-gray-100 align-top hover:bg-gray-50 dark:border-white/5 dark:hover:bg-white/5">
                    {todas ? <td className="p-3 text-xs"><Link className="hover:underline" href={`/propiedades?${base}`}>{p.corredora}</Link></td> : null}
                    <td className="p-3">
                      <div className="flex gap-3">
                        {p.foto ? <img src={p.foto} alt="" className="h-12 w-16 shrink-0 rounded object-cover" loading="lazy" /> : <div className="h-12 w-16 shrink-0 rounded bg-gray-100 dark:bg-white/10" />}
                        <div>
                          <Link className="font-medium text-indigo-600 hover:underline dark:text-indigo-400" href={`/propiedad?${base}&id=${p.id}`}><b>{p.codigo}</b> · {p.titulo}</Link>
                          <div className="text-xs text-gray-500">{tipoProp(p.tipo)}{p.direccion ? ` · ${p.direccion}` : ""}{p.archivada ? " · archivada" : ""}</div>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap p-3">{p.venta ? <>{precio(p.precioVenta, p.monedaVenta)}<div><Badge tono={tonoProp(p.estadoVenta)}>{estadoProp(p.estadoVenta)}</Badge></div></> : <span className="text-gray-400">—</span>}</td>
                    <td className="whitespace-nowrap p-3">{p.arriendo ? <>{precio(p.precioArriendo, p.monedaArriendo)}<div><Badge tono={tonoProp(p.estadoArriendo)}>{estadoProp(p.estadoArriendo)}</Badge></div></> : <span className="text-gray-400">—</span>}</td>
                    <td className="p-3 text-xs">{p.captador || <span className="text-gray-400">—</span>}</td>
                    <td className="whitespace-nowrap p-3 text-xs text-gray-500">{p.fotos} fotos · {p.personas} personas · {p.negocios} negocios</td>
                    <td className="whitespace-nowrap p-3" title={fechaHora(p.actualizado)}>{hace(p.actualizado)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!onLoading && !propiedades.items.length ? <p className="p-4 text-sm text-gray-500">No hay propiedades con estos filtros.</p> : null}
        </div>
      )}
      <div className="flex items-center justify-between text-sm text-gray-500">
        <span>{propiedades.total} propiedades</span>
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

export default function Propiedades() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
