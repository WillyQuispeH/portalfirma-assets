"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { hace, fechaHora, telefonoTxt } from "@/utils/formato";
import { ROL } from "@/utils/personas";
import CorredoraNav from "@/components/layout/CorredoraNav";
import IrACorredoras from "@/components/layout/IrACorredoras";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import InputText from "@/components/ui/InputText";

function Lista({ corredoraId, nombre }: { corredoraId: string; nombre: string }) {
  const { personas, onLoading, error, adminPersonas } = useAdmin();
  const [q, setQ] = useState("");
  const [eliminadas, setEliminadas] = useState(false);
  const [pagina, setPagina] = useState(0);

  // al buscar se espera un instante para no llamar a la API en cada letra
  useEffect(() => {
    const t = setTimeout(() => void adminPersonas(corredoraId, q, eliminadas, pagina), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [corredoraId, q, eliminadas, pagina, adminPersonas]);

  const base = `c=${corredoraId}&n=${encodeURIComponent(nombre)}`;
  const paginas = Math.max(1, Math.ceil(personas.total / personas.porPagina));
  return (
    <section className="flex flex-col gap-4">
      <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="personas" titulo={`Personas de ${nombre}`} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1"><InputText id="q" label="Buscar" placeholder="Nombre, RUT, correo o teléfono" value={q} onChange={(e) => { setQ(e.target.value); setPagina(0); }} /></div>
        <label className="flex items-center gap-2 pb-2 text-sm font-medium"><input type="checkbox" checked={eliminadas} onChange={(e) => { setEliminadas(e.target.checked); setPagina(0); }} /> Ver eliminadas</label>
        <Link href={`/persona?${base}&p=nueva`} className="rounded-md bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-500">Nueva persona</Link>
      </div>
      <ErrorMessage message={error} />
      {onLoading && !personas.items.length ? <Spinner /> : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5"><tr><th className="p-3">Persona</th><th className="p-3">RUT</th><th className="p-3">Contacto</th><th className="p-3">Roles</th><th className="p-3">Actualizada</th></tr></thead>
            <tbody>
              {personas.items.map((p) => (
                <tr key={p.id} className="border-t border-gray-100 align-top hover:bg-gray-50 dark:border-white/5 dark:hover:bg-white/5">
                  <td className="p-3"><Link className="font-medium text-indigo-600 hover:underline dark:text-indigo-400" href={`/persona?${base}&p=${p.id}`}>{p.nombre}</Link>{p.eliminada ? <span className="ml-2"><Badge tono="rojo">Eliminada</Badge></span> : null}{p.tipo === "juridica" ? <span className="ml-2"><Badge>Empresa</Badge></span> : null}</td>
                  <td className="whitespace-nowrap p-3">{p.rut || <span className="text-gray-400">Sin RUT</span>}</td>
                  <td className="p-3 text-xs">{p.email || <span className="text-gray-400">—</span>}<div className="text-gray-500">{p.telefono ? telefonoTxt(p.telefono) : ""}</div></td>
                  <td className="p-3"><div className="flex flex-wrap gap-1">{p.roles.map((r) => <Badge key={r}>{ROL[r] ?? r}</Badge>)}</div></td>
                  <td className="whitespace-nowrap p-3" title={fechaHora(p.actualizada)}>{hace(p.actualizada)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!onLoading && !personas.items.length ? <p className="p-4 text-sm text-gray-500">No hay personas con estos filtros.</p> : null}
        </div>
      )}
      <div className="flex items-center justify-between text-sm text-gray-500">
        <span>{personas.total} personas</span>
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

export default function Personas() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
