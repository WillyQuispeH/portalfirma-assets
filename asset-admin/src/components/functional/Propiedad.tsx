"use client";

import { Suspense, useEffect, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { fechaHora, telefonoTxt } from "@/utils/formato";
import { estadoProp, precio, tipoProp, tonoProp } from "@/utils/propiedades";
import { tonoDoc, textoDoc } from "@/utils/documentos";
import { rutaReportar } from "@/utils/incidencias";
import CorredoraNav from "@/components/layout/CorredoraNav";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";

const Caja = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <div className="flex flex-col gap-2 rounded-lg border border-gray-200 p-4 dark:border-white/10">
    <h2 className="text-base font-semibold">{titulo}</h2>
    {children}
  </div>
);
const Nada = ({ texto }: { texto: string }) => <p className="text-sm text-gray-500">{texto}</p>;

function Ficha({ corredoraId, nombre, id }: { corredoraId: string; nombre: string; id: string }) {
  const { propiedad: p, error, adminPropiedad } = useAdmin();
  useEffect(() => { void adminPropiedad(corredoraId, id); }, [corredoraId, id, adminPropiedad]);
  if (!p || p.id !== id) return <>{error ? <ErrorMessage message={error} /> : <Spinner />}</>;

  const corr = nombre || p.corredora;
  const base = `c=${corredoraId}&n=${encodeURIComponent(corr)}`;
  const c = p.caracteristicas;
  const datos: [string, ReactNode][] = [
    ["Sup. total", c.supTotal != null ? `${c.supTotal} m²` : null],
    ["Sup. útil", c.supUtil != null ? `${c.supUtil} m²` : null],
    ["Dormitorios", c.dormitorios],
    ["Baños", c.banos],
    ["Estacionamientos", c.estacionamientos],
    ["Bodegas", c.bodegas],
    ["Gastos comunes", c.gastosComunes != null ? precio(c.gastosComunes, "CLP") : null],
    ["Amoblado", c.amoblado ? "Sí" : "No"],
    ["Rol", p.rol || null],
    ["Región", p.region || null],
  ];
  return (
    <section className="flex flex-col gap-4">
      <CorredoraNav corredoraId={corredoraId} nombre={corr} actual="propiedades" titulo={`${p.codigo} · ${p.titulo}`} />
      <div className="flex flex-wrap items-center gap-2">
        <Badge tono="indigo">{tipoProp(p.tipo)}</Badge>
        {p.archivada ? <Badge>Archivada</Badge> : null}{p.eliminada ? <Badge tono="rojo">Eliminada</Badge> : null}
        <span className="text-xs text-gray-500">{p.direccion || "Sin dirección"}{p.origen ? ` · origen ${p.origen}` : ""} · creada {fechaHora(p.creado)} · actualizada {fechaHora(p.actualizado)}</span>
        <Link href={rutaReportar({ titulo: `Problema con la propiedad ${p.codigo}`, modulo: "propiedad", corredoraId, corredora: corr, enlace: `/propiedad?${base}&id=${p.id}` })} className="ml-auto rounded-md bg-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-300 dark:bg-white/10 dark:text-gray-100 dark:hover:bg-white/20">Reportar</Link>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-gray-200 p-3 text-sm dark:border-white/10"><p className="text-xs text-gray-500">Venta</p>{p.venta ? <>{precio(p.precioVenta, p.monedaVenta)} <Badge tono={tonoProp(p.estadoVenta)}>{estadoProp(p.estadoVenta)}</Badge></> : "No se vende"}</div>
        <div className="rounded-lg border border-gray-200 p-3 text-sm dark:border-white/10"><p className="text-xs text-gray-500">Arriendo</p>{p.arriendo ? <>{precio(p.precioArriendo, p.monedaArriendo)} <Badge tono={tonoProp(p.estadoArriendo)}>{estadoProp(p.estadoArriendo)}</Badge></> : "No se arrienda"}</div>
        <div className="rounded-lg border border-gray-200 p-3 text-sm dark:border-white/10"><p className="text-xs text-gray-500">Captador</p>{p.captador ? <>{p.captador.nombre}<p className="text-xs text-gray-500">{p.captador.email}</p></> : "—"}</div>
      </div>

      {p.fotos.length ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {p.fotos.map((f) => <a key={f.id} href={f.url} target="_blank" rel="noreferrer"><img src={f.url} alt="" loading="lazy" className={`h-28 w-40 shrink-0 rounded object-cover ${f.destacada ? "ring-2 ring-indigo-500" : ""}`} /></a>)}
        </div>
      ) : null}

      <Caja titulo="Características">
        <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 md:grid-cols-5">
          {datos.map(([k, v]) => <p key={k}><span className="text-xs text-gray-500">{k}</span><br />{v ?? "—"}</p>)}
        </div>
        {p.etiquetas.length ? <p className="flex flex-wrap gap-1">{p.etiquetas.map((e) => <Badge key={e}>{e}</Badge>)}</p> : null}
        {p.descripcion ? <p className="whitespace-pre-wrap text-sm">{p.descripcion}</p> : null}
        {p.notasInternas ? <p className="whitespace-pre-wrap text-sm text-gray-500"><b>Notas internas:</b> {p.notasInternas}</p> : null}
      </Caja>

      <Caja titulo={`Personas (${p.personas.length})`}>
        {p.personas.length ? p.personas.map((x) => (
          <p key={`${x.id}-${x.rol}`} className="text-sm"><Link className="text-indigo-600 hover:underline dark:text-indigo-400" href={`/persona?${base}&p=${x.id}`}>{x.nombre}</Link> <Badge>{x.rol}</Badge> <span className="text-xs text-gray-500">{[x.rut, x.email, x.telefono ? telefonoTxt(x.telefono) : ""].filter(Boolean).join(" · ")}</span></p>
        )) : <Nada texto="Sin personas vinculadas." />}
      </Caja>

      <Caja titulo={`Negocios (${p.negocios.length})`}>
        {p.negocios.length ? p.negocios.map((n) => (
          <p key={n.id} className="text-sm"><Link className="font-medium text-indigo-600 hover:underline dark:text-indigo-400" href={`/negocio?${base}&id=${encodeURIComponent(n.id)}`}>{n.codigo || "Sin código"}</Link> · {n.tipo} · {n.etapa} <Badge>{n.estado}</Badge> <span className="text-xs text-gray-500">{fechaHora(n.actualizado)}</span></p>
        )) : <Nada texto="Sin negocios." />}
      </Caja>

      <Caja titulo={`Documentos enviados a firmar (${p.firmas.length})`}>
        {p.firmas.length ? p.firmas.map((f) => (
          <p key={f.id} className="text-sm"><Link className="text-indigo-600 hover:underline dark:text-indigo-400" href={`/documento?${base}&id=${encodeURIComponent(f.id)}`}>{f.documento}</Link> <Badge tono={tonoDoc(f.estado)}>{textoDoc(f.estado)}</Badge> <span className="text-xs text-gray-500">{f.firmados} de {f.total} firmaron{f.operacion ? ` · operación ${f.operacion}` : ""} · {fechaHora(f.enviado)}</span></p>
        )) : <Nada texto="Ninguno todavía." />}
      </Caja>

      <Caja titulo={`Archivos (${p.archivos.length})`}>
        {p.archivos.length ? p.archivos.map((a) => <p key={a.id} className="text-sm">{a.nombre} <Badge>{a.tipo}</Badge> <span className="text-xs text-gray-500">{fechaHora(a.creado)}</span></p>) : <Nada texto="Sin archivos." />}
      </Caja>

      <details className="rounded-lg border border-gray-200 p-4 dark:border-white/10">
        <summary className="cursor-pointer text-base font-semibold">Portales y ficha tal como están guardados</summary>
        <pre className="mt-3 max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-gray-50 p-3 text-xs dark:bg-white/5">{JSON.stringify({ portales: p.portales, ficha: p.ficha }, null, 2)}</pre>
      </details>
    </section>
  );
}

function Raiz() {
  const q = useSearchParams();
  const c = q.get("c") ?? "";
  const id = q.get("id") ?? "";
  return c && id ? <Ficha corredoraId={c} nombre={q.get("n") ?? ""} id={id} /> : <p className="text-sm text-gray-500">Falta elegir la propiedad. <Link href="/propiedades" className="text-indigo-600 hover:underline">Ir a Propiedades</Link></p>;
}

export default function Propiedad() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
