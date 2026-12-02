"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { fechaHora, telefonoTxt } from "@/utils/formato";
import { tonoDoc, textoDoc } from "@/utils/documentos";
import { rutaReportar } from "@/utils/incidencias";
import CorredoraNav from "@/components/layout/CorredoraNav";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";

function Ficha({ corredoraId, nombre, id }: { corredoraId: string; nombre: string; id: string }) {
  const { documento: d, error, adminDocumento } = useAdmin();
  useEffect(() => { void adminDocumento(corredoraId, id); }, [corredoraId, id, adminDocumento]);
  if (!d || d.id !== id) return <>{error ? <ErrorMessage message={error} /> : <Spinner />}</>;

  const base = `c=${corredoraId}&n=${encodeURIComponent(nombre || d.corredora)}`;
  return (
    <section className="flex flex-col gap-4">
      <CorredoraNav corredoraId={corredoraId} nombre={nombre || d.corredora} actual="documentos" titulo={d.documento || "Documento"} />
      <div className="flex flex-wrap items-center gap-2">
        <Badge tono={tonoDoc(d.estado)}>{textoDoc(d.estado)}</Badge>{d.legalizado ? <Badge>Legalizado</Badge> : null}{d.eliminado ? <Badge tono="rojo">Eliminado</Badge> : null}
        <span className="text-xs text-gray-500">{d.operacion ? `operación ${d.operacion}` : "sin operación"} · origen {d.origen} · {d.firmados} de {d.total} firmaron</span>
        <Link href={rutaReportar({ titulo: `Problema con el documento ${d.documento}${d.operacion ? ` (op. ${d.operacion})` : ""}`, modulo: "documento", corredoraId, corredora: nombre || d.corredora, enlace: `/documento?${base}&id=${encodeURIComponent(d.id)}` })} className="ml-auto rounded-md bg-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-300 dark:bg-white/10 dark:text-gray-100 dark:hover:bg-white/20">Reportar</Link>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-gray-200 p-3 text-sm dark:border-white/10"><p className="text-xs text-gray-500">Enviado</p>{fechaHora(d.enviado)}<p className="text-xs text-gray-500">{d.enviadoPor ? `${d.enviadoPor.nombre} · ${d.enviadoPor.email}` : "—"}</p></div>
        <div className="rounded-lg border border-gray-200 p-3 text-sm dark:border-white/10"><p className="text-xs text-gray-500">Firmado</p>{fechaHora(d.firmado)}<p className="text-xs text-gray-500">última consulta a Portalfirma: {fechaHora(d.revisado)}</p></div>
        <div className="rounded-lg border border-gray-200 p-3 text-sm dark:border-white/10">
          <p className="text-xs text-gray-500">Negocio y propiedades</p>
          {d.negocioId ? <Link className="font-medium text-indigo-600 hover:underline dark:text-indigo-400" href={`/negocio?${base}&id=${encodeURIComponent(d.negocioId)}`}>{d.negocio || "Ver negocio"}</Link> : "Sin negocio"}
          {d.propiedades.map((p) => <p key={p.id} className="text-xs text-gray-500"><Link className="text-indigo-600 hover:underline dark:text-indigo-400" href={`/propiedad?${base}&id=${p.id}`}><b>{p.codigo}</b> · {p.titulo}</Link>{p.direccion ? ` · ${p.direccion}` : ""}</p>)}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
        <h2 className="p-3 text-base font-semibold">Firmantes</h2>
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5"><tr><th className="p-3">Nombre</th><th className="p-3">RUT</th><th className="p-3">Rol</th><th className="p-3">Contacto</th><th className="p-3">Estado</th></tr></thead>
          <tbody>
            {d.firmantes.map((f, i) => (
              <tr key={i} className="border-t border-gray-100 dark:border-white/5">
                <td className="p-3">{f.personaId ? <Link className="text-indigo-600 hover:underline dark:text-indigo-400" href={`/persona?${base}&p=${f.personaId}`}>{f.nombre || "Sin nombre"}</Link> : f.nombre || "Sin nombre"}</td>
                <td className="p-3 text-xs">{f.rut || "—"}</td>
                <td className="p-3 text-xs">{f.rol || "—"}</td>
                <td className="p-3 text-xs">{f.email || "—"}<div className="text-gray-500">{f.telefono ? telefonoTxt(f.telefono) : ""}</div></td>
                <td className="p-3"><Badge tono={f.firmo ? "verde" : "amarillo"}>{f.firmo ? "Firmó" : "Pendiente"}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!d.firmantes.length ? <p className="p-3 text-sm text-gray-500">No hay firmantes guardados.</p> : null}
      </div>

      <details className="rounded-lg border border-gray-200 p-4 dark:border-white/10">
        <summary className="cursor-pointer text-base font-semibold">Datos tal como están guardados</summary>
        <pre className="mt-3 max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-gray-50 p-3 text-xs dark:bg-white/5">{JSON.stringify(d.datos, null, 2)}</pre>
      </details>
    </section>
  );
}

function Raiz() {
  const q = useSearchParams();
  const c = q.get("c") ?? "";
  const id = q.get("id") ?? "";
  return c && id ? <Ficha corredoraId={c} nombre={q.get("n") ?? ""} id={id} /> : <p className="text-sm text-gray-500">Falta elegir el documento. <Link href="/documentos" className="text-indigo-600 hover:underline">Ir a Documentos</Link></p>;
}

export default function Documento() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
