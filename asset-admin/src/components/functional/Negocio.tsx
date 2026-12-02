"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { fechaHora } from "@/utils/formato";
import { rutaReportar } from "@/utils/incidencias";
import CorredoraNav from "@/components/layout/CorredoraNav";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";

function Ficha({ corredoraId, nombre, id }: { corredoraId: string; nombre: string; id: string }) {
  const { negocio: n, error, adminNegocio } = useAdmin();
  useEffect(() => { void adminNegocio(corredoraId, id); }, [corredoraId, id, adminNegocio]);
  if (!n || n.id !== id) return <>{error ? <ErrorMessage message={error} /> : <Spinner />}</>;

  const base = `c=${corredoraId}&n=${encodeURIComponent(nombre)}`;
  return (
    <section className="flex flex-col gap-4">
      <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="negocios" titulo={`${n.codigo || "Negocio"} · ${n.tipo}`} />
      <div className="flex flex-wrap items-center gap-2">
        <Badge tono="indigo">{n.etapa}</Badge><Badge>{n.estado}</Badge>{n.eliminado ? <Badge tono="rojo">Eliminado</Badge> : null}
        {n.proximaFecha ? <span className="text-xs text-gray-500">próxima acción {n.proximaFecha}</span> : null}
        <span className="text-xs text-gray-500">creado {fechaHora(n.creado)} · actualizado {fechaHora(n.actualizado)}</span>
        <Link href={rutaReportar({ titulo: `Problema con el negocio ${n.codigo || n.id}`, modulo: "negocio", corredoraId, corredora: nombre, enlace: `/negocio?${base}&id=${encodeURIComponent(n.id)}` })} className="ml-auto rounded-md bg-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-300 dark:bg-white/10 dark:text-gray-100 dark:hover:bg-white/20">Reportar</Link>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-gray-200 p-3 text-sm dark:border-white/10"><p className="text-xs text-gray-500">Cliente</p>{n.cliente ? <Link className="font-medium text-indigo-600 hover:underline dark:text-indigo-400" href={`/persona?${base}&p=${n.cliente.id}`}>{n.cliente.nombre}</Link> : "—"}<p className="text-xs text-gray-500">{n.cliente?.rut}</p></div>
        <div className="rounded-lg border border-gray-200 p-3 text-sm dark:border-white/10"><p className="text-xs text-gray-500">Propiedad</p>{n.propiedad ? <><Link className="font-medium text-indigo-600 hover:underline dark:text-indigo-400" href={`/propiedad?${base}&id=${n.propiedad.id}`}><b>{n.propiedad.codigo}</b> · {n.propiedad.titulo}</Link><p className="text-xs text-gray-500">{n.propiedad.direccion}</p></> : "—"}</div>
        <div className="rounded-lg border border-gray-200 p-3 text-sm dark:border-white/10"><p className="text-xs text-gray-500">Corredor a cargo</p>{n.corredor ? <>{n.corredor.nombre}<p className="text-xs text-gray-500">{n.corredor.email}</p></> : "—"}</div>
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-gray-200 p-4 dark:border-white/10">
        <h2 className="text-base font-semibold">Documentos enviados a firmar</h2>
        {n.firmas.length ? n.firmas.map((f) => (
          <p key={f.id} className="text-sm">{f.documento} <Badge tono={f.estado === "firmado" ? "verde" : f.estado === "en_firma" ? "amarillo" : "rojo"}>{f.estado}</Badge>{f.legalizado ? <> <Badge>Legalizado</Badge></> : null} <span className="text-gray-500">· {f.firmados} de {f.total} firmaron{f.operacion ? ` · operación ${f.operacion}` : ""} · {fechaHora(f.enviado)}</span></p>
        )) : <p className="text-sm text-gray-500">Ninguno todavía.</p>}
      </div>

      <div className="flex flex-col gap-1 rounded-lg border border-gray-200 p-4 dark:border-white/10">
        <h2 className="mb-1 text-base font-semibold">Historial</h2>
        {n.historial.length ? n.historial.map((h, i) => <p key={i} className="text-sm"><span className="text-xs text-gray-500">{fechaHora(h.fecha)}</span> · {h.texto}</p>) : <p className="text-sm text-gray-500">Sin historial.</p>}
      </div>

      <details className="rounded-lg border border-gray-200 p-4 dark:border-white/10">
        <summary className="cursor-pointer text-base font-semibold">Datos tal como están guardados</summary>
        <pre className="mt-3 max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-gray-50 p-3 text-xs dark:bg-white/5">{JSON.stringify(n.datos, null, 2)}</pre>
      </details>
    </section>
  );
}

function Raiz() {
  const q = useSearchParams();
  const c = q.get("c") ?? "";
  const id = q.get("id") ?? "";
  return c && id ? <Ficha corredoraId={c} nombre={q.get("n") ?? ""} id={id} /> : <p className="text-sm text-gray-500">Falta elegir el negocio. <Link href="/negocios" className="text-indigo-600 hover:underline">Ir a Negocios</Link></p>;
}

export default function Negocio() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
