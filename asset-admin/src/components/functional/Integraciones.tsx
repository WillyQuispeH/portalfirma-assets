"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import { fechaHora, hace } from "@/utils/formato";
import type { IInformePublicacion } from "@/store/interfaces/admin.interface";
import CorredoraNav from "@/components/layout/CorredoraNav";
import IrACorredoras from "@/components/layout/IrACorredoras";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import WhatsappMeta from "@/components/functional/WhatsappMeta";
import SitioWeb from "@/components/functional/SitioWeb";

const PORTAL: Record<string, string> = { pi: "Portal Inmobiliario", toctoc: "TOCTOC", chilepropiedades: "Chilepropiedades", broku: "Broku", yapo: "Yapo" };
const Si = ({ ok, si = "Conectado", no = "Sin conectar" }: { ok: boolean; si?: string; no?: string }) => <Badge tono={ok ? "verde" : "gris"}>{ok ? si : no}</Badge>;

function Informe({ inf, base, titulo }: { inf: IInformePublicacion; base: string; titulo: string }) {
  const prop = (id: string, codigo: string) => <Link className="font-medium text-indigo-600 hover:underline dark:text-indigo-400" href={`/propiedad?${base}&id=${id}`}>{codigo}</Link>;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4 dark:border-white/10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{titulo}</h2>
        <span className="text-xs text-gray-500">{fechaHora(inf.inicio)} · {inf.motivo}{inf.fin ? "" : " · en curso"}</span>
      </div>
      {inf.error ? <ErrorMessage message={inf.error} /> : null}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(inf.portales).map(([id, x]) => (
          <div key={id} className="rounded-md bg-gray-50 p-3 text-sm dark:bg-white/5">
            <p className="font-medium">{PORTAL[id] ?? id} <Si ok={x.conectado} /></p>
            {x.detectados != null ? <p className="text-xs text-gray-500">{x.detectados} avisos en la cuenta · {x.vinculados ?? 0} vinculados ahora</p> : null}
            <p className="text-xs text-gray-500">{x.publicados} publicados · {x.fallidos} rechazados{x.cupoAgotado ? " · sin cupo" : ""}</p>
            {x.error ? <p className="text-xs text-red-600">{x.error}</p> : null}
          </div>
        ))}
      </div>
      {inf.publicados.length ? (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Publicadas ({inf.publicados.length})</summary>
          <div className="mt-2 flex flex-col gap-1 text-sm">{inf.publicados.map((x, i) => <p key={i}>{prop(x.propiedadId, x.codigo)} · {PORTAL[x.portal] ?? x.portal} · {x.op}{x.aviso ? <span className="text-xs text-gray-500"> · {x.aviso}</span> : null}</p>)}</div>
        </details>
      ) : null}
      {inf.pendientes.length ? (
        <details>
          <summary className="cursor-pointer text-sm font-medium">No se publicaron por falta de datos ({inf.pendientes.length})</summary>
          <div className="mt-2 flex flex-col gap-1 text-sm">{inf.pendientes.map((x, i) => <p key={i}>{prop(x.propiedadId, x.codigo)} · {PORTAL[x.portal] ?? x.portal} · {x.op} <span className="text-xs text-gray-500">— falta: {x.faltan.join(", ")}</span></p>)}</div>
        </details>
      ) : null}
      {inf.sinPropiedad.length ? (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Avisos en los portales sin propiedad en Asset ({inf.sinPropiedad.length})</summary>
          <p className="mt-1 text-xs text-gray-500">Están publicados en la cuenta, pero no se pudo saber de qué propiedad son. Asset no los toca.</p>
          <div className="mt-2 flex flex-col gap-1 text-sm">{inf.sinPropiedad.map((x, i) => <p key={i}>{PORTAL[x.portal] ?? x.portal} · {x.url ? <a className="text-indigo-600 hover:underline dark:text-indigo-400" href={x.url} target="_blank" rel="noreferrer">{x.titulo || x.id}</a> : x.titulo || x.id}<span className="text-xs text-gray-500"> · {x.id}{x.referencia ? ` · ref. ${x.referencia}` : ""}</span></p>)}</div>
        </details>
      ) : null}
    </div>
  );
}

function Panel({ corredoraId, nombre }: { corredoraId: string; nombre: string }) {
  const { integraciones: d, convecta, onLoading, onSaving, error, aviso, adminIntegraciones, adminMensajeria, adminPublicacionAuto, adminDetectar, adminPublicarAhora, adminSincronizarConvecta, adminCpToken, adminCpQuitar, adminCpRevisar } = useAdmin();
  const [token, setToken] = useState("");
  useEffect(() => { void adminIntegraciones(corredoraId); }, [corredoraId, adminIntegraciones]);
  const base = `c=${corredoraId}&n=${encodeURIComponent(nombre)}`;
  const auto = d?.publicacionAuto;
  const informe = auto?.ultimo && (!auto.ultimaDeteccion || auto.ultimo.inicio >= auto.ultimaDeteccion.inicio) ? auto.ultimo : auto?.ultimaDeteccion;

  const canales = d?.mensajeria === "CANALES";
  const cambiarMensajeria = () => {
    if (!d) return;
    const txt = canales
      ? `¿Volver ${nombre} a wechatia?

El escritorio vuelve a mostrar los botones de wechatia y se vuelve a leer su cuenta. Lo que entre por Meta propio deja de llevarse a Leads.`
      : `¿Pasar ${nombre} a Meta propio (asset-channels)?

El escritorio muestra «Conectar Meta» en vez de los botones de wechatia y deja de leer su cuenta de wechatia (no se borra nada). Úsalo solo si la corredora ya va a conectar su Meta.`;
    if (confirm(txt)) void adminMensajeria(corredoraId, canales ? "WECHATIA" : "CANALES");
  };

  const cambiar = () => {
    if (!auto) return;
    const txt = auto.activo
      ? `¿Apagar la publicación automática de ${nombre}? Los avisos ya publicados no se tocan.`
      : `¿Activar la publicación automática de ${nombre}?\n\nPrimero se revisa lo que ya está publicado en cada portal (de Asset, Convecta u otro sistema) y se vincula a su propiedad. Después se publica lo que falte y cada propiedad nueva o editada con los datos necesarios. Usa el paquete de avisos de la cuenta de Mercado Libre.`;
    if (confirm(txt)) void adminPublicacionAuto(corredoraId, !auto.activo);
  };

  return (
    <section className="flex flex-col gap-4">
      <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="integraciones" titulo={`Integraciones de ${nombre}`} />
      <div className="flex justify-end">
        <Button label={onLoading ? "Recargando…" : "Recargar"} variant="secondary" disabled={onLoading} onClick={() => void adminIntegraciones(corredoraId)} />
      </div>
      <ErrorMessage message={error} />
      {aviso ? <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">{aviso}</p> : null}
      {!d ? (onLoading ? <Spinner /> : null) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 p-4 dark:border-white/10">
            <div>
              <h2 className="text-base font-semibold">Mensajes: {canales ? "Meta propio (asset-channels)" : "wechatia"} <Badge tono={canales ? "verde" : "gris"}>{canales ? "Meta propio" : "wechatia"}</Badge></h2>
              <p className="text-xs text-gray-500">Define quién maneja WhatsApp, Messenger, Instagram y Lead Ads de {nombre}. Con «Meta propio» el escritorio muestra «Conectar Meta» y se deja de leer wechatia; sin él, todo sigue como hoy.</p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={canales} disabled={onSaving} onChange={cambiarMensajeria} /> {canales ? "Meta propio" : "Usar Meta propio"}
            </label>
          </div>

          {canales ? <WhatsappMeta corredoraId={corredoraId} nombre={nombre} /> : null}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {d.resumen.map((r) => (
              <div key={r.id} className="rounded-lg border border-gray-200 p-3 text-sm dark:border-white/10">
                <p className="text-xs text-gray-500">{r.nombre}</p>
                <Si ok={r.conectado} />
                <p className="mt-1 truncate text-xs text-gray-500" title={r.detalle}>{r.detalle}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4 dark:border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Cartera desde Convecta <Si ok={!!d.resumen.find((r) => r.id === "convecta")?.conectado} /></h2>
                <p className="text-xs text-gray-500">Trae las propiedades de la cuenta de Convecta de {nombre}: crea las nuevas y actualiza las demás sin pisar lo editado en Asset. Cada una queda con el corredor que tenga el mismo correo.</p>
              </div>
              <Button
                label={onSaving ? "Sincronizando…" : "Sincronizar Convecta"}
                disabled={onSaving || !d.resumen.find((r) => r.id === "convecta")?.conectado}
                onClick={() => { if (confirm(`¿Sincronizar la cartera de ${nombre} con Convecta?${auto?.activo ? "\n\nLa publicación automática está activa: después se publicará en los portales lo que falte." : ""}`)) void adminSincronizarConvecta(corredoraId); }}
              />
            </div>
            {convecta ? (
              <div className="rounded-md bg-gray-50 p-3 text-sm dark:bg-white/5">
                <p>{convecta.total} propiedades en Convecta · <b>{convecta.nuevas}</b> nuevas · <b>{convecta.actualizadas}</b> actualizadas · {convecta.sinCambios} sin cambios · {convecta.personas} propietarios · {convecta.captadores} captadores asignados</p>
                {convecta.sinCaptador ? (
                  <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                    {convecta.sinCaptador} sin captador (el correo del corredor en Convecta no es de ningún usuario): {convecta.sinCorredor.map((x) => `${x.nombre || x.email || "sin correo"} (${x.propiedades})`).join(", ")}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4 dark:border-white/10">
            <div>
              <h2 className="text-base font-semibold">Contactos de Chilepropiedades <Si ok={d.chilepropiedades.conectado} /></h2>
              <p className="text-xs text-gray-500">
                Con el token de la integración, el servidor lee cada 5 minutos los mensajes de los avisos y los deja como interesados en su propiedad.
                {d.chilepropiedades.conectado ? ` ${d.chilepropiedades.leads} recibidos · última lectura ${d.chilepropiedades.ultimaSync ? hace(d.chilepropiedades.ultimaSync) : "pendiente"}.` : ""}
                {d.chilepropiedades.conectado ? <> <button type="button" className="text-red-600 hover:underline" onClick={() => { if (confirm("¿Quitar el token de Chilepropiedades? Se dejan de leer los contactos.")) void adminCpQuitar(corredoraId); }}>Quitar token</button></> : null}
              </p>
              {d.chilepropiedades.error ? <p className="text-xs text-red-600">{d.chilepropiedades.error}</p> : null}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={d.chilepropiedades.conectado ? "Token nuevo (para cambiarlo)" : "Token de Chilepropiedades"} className="min-w-64 flex-1 rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-white/20" />
              {d.chilepropiedades.conectado ? <Button label="Leer ahora" variant="secondary" disabled={onSaving} onClick={() => void adminCpRevisar(corredoraId)} /> : null}
              <Button label="Guardar token" disabled={onSaving || token.trim().length < 16} onClick={async () => { if (await adminCpToken(corredoraId, token)) setToken(""); }} />
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4 dark:border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Publicación automática <Si ok={!!auto?.activo} si="Activa" no="Apagada" /></h2>
                <p className="text-xs text-gray-500">
                  Al importar desde Convecta y al crear o editar una propiedad, publica en los portales conectados lo que tenga los datos necesarios y no esté publicado.
                  {auto?.actualizado ? ` Cambiada ${hace(auto.actualizado)}.` : ""}
                </p>
              </div>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={!!auto?.activo} disabled={onSaving} onChange={cambiar} /> {auto?.activo ? "Activa" : "Activar"}
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button label={onSaving ? "Revisando…" : "Revisar lo publicado"} variant="secondary" disabled={onSaving} onClick={() => void adminDetectar(corredoraId)} />
              {auto?.activo ? <Button label="Publicar ahora" disabled={onSaving} onClick={() => { if (confirm("¿Publicar ahora lo que falte en los portales?")) void adminPublicarAhora(corredoraId); }} /> : null}
            </div>
            <p className="text-xs text-gray-500">Contacto de los avisos: WhatsApp {d.contacto.whatsapp ?? "sin número"}{d.contacto.email ? ` · ${d.contacto.email}` : ""} · tipo de aviso {d.contacto.tipoAviso}{d.konver?.cupo != null ? ` · cupo ${d.konver.cupo} por portal` : ""}{d.konver?.pi?.tipos?.length ? ` · quedan ${d.konver.pi.tipos.map((t) => `${t.nombre} ${t.restantes ?? "?"}`).join(", ")}` : ""}</p>
          </div>

          <SitioWeb corredoraId={corredoraId} nombre={nombre} />

          {informe ? <Informe inf={informe} base={base} titulo={informe === auto?.ultimo ? "Última publicación automática" : "Última revisión de lo publicado"} /> : null}

          <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
            <h2 className="p-3 text-base font-semibold">Propiedades en cada portal <span className="text-sm font-normal text-gray-500">({d.propiedades} propiedades activas)</span></h2>
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5"><tr><th className="p-3">Portal</th><th className="p-3">Conexión</th><th className="p-3">Publicados</th><th className="p-3">Pausados</th><th className="p-3">Vinculados</th><th className="p-3">Con error</th></tr></thead>
              <tbody>
                {d.portales.map((p) => (
                  <tr key={p.id} className="border-t border-gray-100 dark:border-white/5">
                    <td className="p-3">{p.nombre} <span className="text-xs text-gray-500">· {p.via === "feed" ? "feed" : "KONVER"}</span></td>
                    <td className="p-3"><Si ok={p.conectado} si={p.via === "feed" ? "Activo" : "Conectado"} />{p.pausado ? <> <Badge tono="amarillo">Pausado</Badge></> : null}</td>
                    <td className="p-3">{p.publicados}</td>
                    <td className="p-3">{p.pausados}</td>
                    <td className="p-3" title="Avisos que ya existían en el portal y se unieron a su propiedad">{p.vinculados}</td>
                    <td className="p-3">{p.conError ? <Badge tono="rojo">{p.conError}</Badge> : 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10">
            <h2 className="p-3 text-base font-semibold">Todas las conexiones</h2>
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5"><tr><th className="p-3">Servicio</th><th className="p-3">De</th><th className="p-3">Estado</th><th className="p-3">Cuenta</th><th className="p-3">Conectada</th><th className="p-3">Error</th></tr></thead>
              <tbody>
                {d.conexiones.map((c) => (
                  <tr key={c.id} className="border-t border-gray-100 align-top dark:border-white/5">
                    <td className="p-3">{c.nombre}</td>
                    <td className="p-3 text-xs">{c.de}</td>
                    <td className="p-3"><Badge tono={c.estado === "activa" ? "verde" : c.estado === "vencida" ? "amarillo" : "rojo"}>{c.estado}</Badge></td>
                    <td className="p-3 text-xs">{c.cuenta ?? "—"}</td>
                    <td className="whitespace-nowrap p-3 text-xs" title={fechaHora(c.conectadoEn)}>{hace(c.conectadoEn)}</td>
                    <td className="p-3 text-xs text-red-600">{c.error ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!d.conexiones.length ? <p className="p-3 text-sm text-gray-500">No tiene nada conectado.</p> : null}
          </div>
        </>
      )}
    </section>
  );
}

function Raiz() {
  const q = useSearchParams();
  const c = q.get("c") ?? "";
  return c ? <Panel corredoraId={c} nombre={q.get("n") ?? ""} /> : <IrACorredoras />;
}

export default function Integraciones() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
