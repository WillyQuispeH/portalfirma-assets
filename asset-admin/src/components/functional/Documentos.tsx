"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { hace, fechaHora } from "@/utils/formato";
import { ESTADOS_DOC, tonoDoc, textoDoc } from "@/utils/documentos";
import CorredoraNav from "@/components/layout/CorredoraNav";
import IrACorredoras from "@/components/layout/IrACorredoras";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import InputText from "@/components/ui/InputText";
import Select from "@/components/ui/Select";

/** documentos enviados a firmar: de una corredora (corredoraId) o de todas (corredoraId vacío) */
function Lista({ corredoraId, nombre }: { corredoraId: string; nombre: string }) {
  const { documentos: guardados, onLoading, error, adminDocumentos } = useAdmin();
  // el store puede venir de antes de que existiera esta sección (recarga en caliente)
  const documentos = guardados ?? { total: 0, porPagina: 100, items: [], conteo: {} };
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState("todos");
  const [pagina, setPagina] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => void adminDocumentos(corredoraId, q, estado, pagina), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [corredoraId, q, estado, pagina, adminDocumentos]);

  const todas = !corredoraId;
  const paginas = Math.max(1, Math.ceil(documentos.total / documentos.porPagina));
  const filtrar = (e: string) => { setEstado(e); setPagina(0); };
  return (
    <section className="flex flex-col gap-4">
      {todas ? (
        <div>
          <h1 className="text-2xl font-bold">Documentos</h1>
          <p className="text-sm text-gray-500">Lo enviado a firmar en todas las corredoras, con su estado y firmantes.</p>
        </div>
      ) : <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="documentos" titulo={`Documentos de ${nombre}`} />}

      <div className="flex flex-wrap gap-2 text-sm">
        {ESTADOS_DOC.map(([k]) => (
          <button key={k} type="button" onClick={() => filtrar(estado === k ? "todos" : k)} className={`rounded-full px-3 py-1 ${estado === k ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/10 dark:text-gray-300"}`}>
            {textoDoc(k)} <b>{documentos.conteo[k] ?? 0}</b>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1"><InputText id="q" label="Buscar" placeholder="Documento, operación, firmante, RUT o quien lo envió" value={q} onChange={(e) => { setQ(e.target.value); setPagina(0); }} /></div>
        <Select id="estado" label="Estado" value={estado} onChange={(e) => filtrar(e.target.value)} opciones={[["todos", "Todos"], ...ESTADOS_DOC]} />
      </div>
      <ErrorMessage message={error} />
      {onLoading && !documentos.items.length ? <Spinner /> : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5">
              <tr>{todas ? <th className="p-3">Corredora</th> : null}<th className="p-3">Documento</th><th className="p-3">Estado</th><th className="p-3">Firmantes</th><th className="p-3">Negocio</th><th className="p-3">Enviado</th></tr>
            </thead>
            <tbody>
              {documentos.items.map((d) => {
                const base = `c=${d.corredoraId}&n=${encodeURIComponent(d.corredora)}`;
                return (
                  <tr key={d.id} className="border-t border-gray-100 align-top hover:bg-gray-50 dark:border-white/5 dark:hover:bg-white/5">
                    {todas ? <td className="p-3 text-xs"><Link className="hover:underline" href={`/documentos?${base}`}>{d.corredora}</Link></td> : null}
                    <td className="p-3">
                      <Link className="font-medium text-indigo-600 hover:underline dark:text-indigo-400" href={`/documento?${base}&id=${encodeURIComponent(d.id)}`}>{d.documento || "Sin nombre"}</Link>
                      <div className="text-xs text-gray-500">{d.operacion ? `operación ${d.operacion}` : "sin operación"} · {d.origen}</div>
                    </td>
                    <td className="p-3">
                      <Badge tono={tonoDoc(d.estado)}>{textoDoc(d.estado)}</Badge>{d.legalizado ? <> <Badge>Legalizado</Badge></> : null}
                      <div className="text-xs text-gray-500">{d.firmados} de {d.total} firmaron</div>
                    </td>
                    <td className="p-3 text-xs">
                      {d.firmantes.length ? d.firmantes.map((f, i) => (
                        <div key={i} className="whitespace-nowrap"><span className={f.firmo ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>{f.firmo ? "✓" : "○"}</span> {f.nombre || f.rut || "Sin nombre"}{f.rol ? <span className="text-gray-500"> · {f.rol}</span> : null}</div>
                      )) : <span className="text-gray-400">—</span>}
                    </td>
                    <td className="p-3 text-xs">{d.negocioId ? <Link className="text-indigo-600 hover:underline dark:text-indigo-400" href={`/negocio?${base}&id=${encodeURIComponent(d.negocioId)}`}>{d.negocio || "Ver negocio"}</Link> : <span className="text-gray-400">—</span>}</td>
                    <td className="whitespace-nowrap p-3" title={fechaHora(d.enviado)}>{hace(d.enviado)}<div className="text-xs text-gray-500">{d.enviadoPor || "—"}</div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!onLoading && !documentos.items.length ? <p className="p-4 text-sm text-gray-500">No hay documentos con estos filtros.</p> : null}
        </div>
      )}
      <div className="flex items-center justify-between text-sm text-gray-500">
        <span>{documentos.total} documentos</span>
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

export default function Documentos() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
