"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useWhatsapp } from "@/store/hooks/useWhatsapp.hook";
import { fechaHora, hace, telefonoTxt } from "@/utils/formato";
import { rutaReportar } from "@/utils/incidencias";
import type { IWaCliente, IWaFallo } from "@/store/interfaces/soporte.interface";
import Spinner from "@/components/ui/Spinner";
import CorredoraNav from "@/components/layout/CorredoraNav";
import IrACorredoras from "@/components/layout/IrACorredoras";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Select from "@/components/ui/Select";
import InputText from "@/components/ui/InputText";

const ROL: Record<string, string> = { propietario: "Propietario", arrendatario: "Arrendatario", comprador: "Comprador", codeudor: "Codeudor", interesado: "Interesado", proveedor: "Proveedor" };
const FILTROS: [string, string][] = [["", "Todos"], ["propietario", "Propietarios"], ["arrendatario", "Arrendatarios"], ["comprador", "Compradores"], ["lead", "Leads (Sofía)"], ["pausados", "Con asistente en pausa"]];

const coincide = (c: IWaCliente, f: string) =>
  !f ? true : f === "lead" ? c.tipo === "lead" : f === "pausados" ? !!c.pausaHasta : c.roles.includes(f);

function Burbuja({ lado, tono, children }: { lado: "izq" | "der"; tono: "gris" | "asistente" | "corredor"; children: string }) {
  const color = tono === "gris" ? "bg-gray-100 dark:bg-white/10" : tono === "asistente" ? "bg-emerald-600 text-white" : "bg-indigo-600 text-white";
  return <div className={`${lado === "der" ? "ml-auto rounded-br-sm" : "mr-auto rounded-bl-sm"} max-w-[80%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm ${color}`}>{children}</div>;
}

function Detalle({ corredoraId, nombre, telefono }: { corredoraId: string; nombre: string; telefono: string }) {
  const { cliente: d, onLoading, onSaving, waCliente, waPausa } = useWhatsapp();
  useEffect(() => { void waCliente(corredoraId, telefono); }, [corredoraId, telefono, waCliente]);
  if (!d || d.telefono !== telefono) return <div className="p-2">{onLoading ? <Spinner /> : null}</div>;

  const enlace = `/whatsapp?c=${corredoraId}&n=${encodeURIComponent(nombre)}&tel=${telefono}`;
  const quien = d.nombre || telefonoTxt(`56${telefono}`);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <h2 className="text-lg font-semibold">{quien}</h2>
          {d.tipo === "lead" ? <Badge tono="indigo">Lead</Badge> : null}
          {d.roles.map((r) => <Badge key={r}>{ROL[r] ?? r}</Badge>)}
          {d.asistente ? <Badge tono="verde">Lo atiende {d.asistente}</Badge> : <Badge tono="amarillo">Número desconocido</Badge>}
        </div>
        <p className="text-xs text-gray-500">{telefonoTxt(`56${telefono}`)}{d.corredor ? ` · corredor a cargo: ${d.corredor}` : ""}{d.ultimaRespuesta ? ` · última respuesta del asistente ${hace(d.ultimaRespuesta)}` : ""}</p>
      </div>

      <div className={`flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 text-sm ${d.pausaHasta ? "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200" : "bg-gray-50 dark:bg-white/5"}`}>
        <span>{d.pausaHasta ? `El asistente está en pausa hasta ${fechaHora(d.pausaHasta)}: no responde a este número.` : "El asistente responde con normalidad a este número."}</span>
        <div className="flex justify-end gap-2">
          <Link href={rutaReportar({ titulo: `Problema en el WhatsApp de ${quien}`, modulo: "whatsapp", corredoraId, corredora: nombre, enlace })} className="rounded-md bg-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-300 dark:bg-white/10 dark:text-gray-100 dark:hover:bg-white/20">Reportar</Link>
          {d.pausaHasta
            ? <Button label="Reanudar al asistente" disabled={onSaving} onClick={() => void waPausa(corredoraId, telefono, "reanudar")} />
            : <Button label="Pausar 3 h" disabled={onSaving} onClick={() => void waPausa(corredoraId, telefono, "pausar", 3)} />}
        </div>
      </div>

      {d.conversacion.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Conversación completa <span className="font-normal text-gray-500">(últimos {d.conversacion.length} mensajes)</span></h3>
          {d.conversacion.map((m, n) => {
            const cliente = m.de === "cliente";
            return (
              <div key={n} className="flex flex-col gap-0.5">
                <Burbuja lado={cliente ? "izq" : "der"} tono={cliente ? "gris" : m.de === "agente" ? "asistente" : "corredor"}>{m.texto || "(sin texto)"}</Burbuja>
                <span className={`px-1 text-[11px] text-gray-400 ${cliente ? "" : "text-right"}`}>{m.autor || (cliente ? "Cliente" : m.de)} · {m.fecha.replace("T", " ").slice(0, 16)}</span>
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Lo que {d.asistente || "el asistente"} tiene presente <span className="font-normal text-gray-500">(sus últimas vueltas, con esto responde)</span></h3>
        {d.hilo.length ? d.hilo.map((m, n) => <Burbuja key={n} lado={m.role === "user" ? "izq" : "der"} tono={m.role === "user" ? "gris" : "asistente"}>{m.content}</Burbuja>) : <p className="text-sm text-gray-500">Todavía no hay conversación guardada con este número.</p>}
      </div>

      {d.envios.length ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">Mensajes programados a este número</h3>
          {d.envios.map((e, n) => <p key={n} className="text-xs text-gray-600 dark:text-gray-400"><Badge tono={e.estado === "enviado" ? "verde" : e.estado === "programado" ? "gris" : "rojo"}>{e.estado}</Badge> {fechaHora(e.cuando)} · {e.texto}</p>)}
        </div>
      ) : null}
    </div>
  );
}

const ASISTENTE: Record<string, string> = { pedro: "Pedro", juanita: "Juanita", diego: "Diego", fernanda: "Fernanda" };
const ESTADO_FALLO: Record<IWaFallo["estado"], [string, "rojo" | "amarillo" | "verde" | "gris"]> = {
  pendiente: ["Falló", "rojo"],
  reintentando: ["Reintentando…", "amarillo"],
  fallido_de_nuevo: ["Volvió a fallar", "rojo"],
  resuelto: ["Resuelto", "verde"],
  descartado: ["Descartado", "gris"],
};

/** acciones del asistente que fallaron por un error del servidor: «Reintentar» las repite y el asistente sigue como si nada */
function Fallos({ corredoraId, fallos }: { corredoraId: string; fallos: IWaFallo[] }) {
  const { reintentando, aviso, waFalloReintentar, waFalloDescartar } = useWhatsapp();
  if (!fallos.length) return null;
  const abierto = (f: IWaFallo) => f.estado === "pendiente" || f.estado === "fallido_de_nuevo" || f.estado === "reintentando";
  return (
    <div>
      <h2 className="mb-2 text-base font-semibold">Acciones del asistente que fallaron <span className="text-sm font-normal text-gray-500">(error del servidor: al reintentar, el asistente le responde al corredor y la conversación sigue normal)</span></h2>
      {aviso ? <p className="mb-2 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">{aviso}</p> : null}
      <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10"><table className="w-full text-left text-sm">
        <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5"><tr><th className="p-3">Cuándo</th><th className="p-3">Corredor</th><th className="p-3">Qué falló</th><th className="p-3">Estado</th><th className="p-3 text-right">Acción</th></tr></thead>
        <tbody>{fallos.map((f) => {
          const [txt, tono] = ESTADO_FALLO[f.estado] ?? [f.estado, "gris" as const];
          const ocupado = reintentando === f.id || f.estado === "reintentando";
          return (
            <tr key={f.id} className="border-t border-gray-100 align-top dark:border-white/5">
              <td className="whitespace-nowrap p-3">{fechaHora(f.creadoEn)}<div className="text-xs text-gray-500">{hace(f.creadoEn)}</div></td>
              <td className="p-3">{f.usuario}<div className="text-xs text-gray-500">con {ASISTENTE[f.asistente] ?? f.asistente}</div></td>
              <td className="p-3"><span className="font-mono text-xs">{f.herramienta}</span>{f.intentos > 1 ? <span className="text-xs text-gray-500"> · falló {f.intentos} veces</span> : null}<div className="mt-0.5 text-xs text-red-700 dark:text-red-300">{f.error}</div></td>
              <td className="p-3"><Badge tono={tono}>{txt}</Badge>{f.reintentadoPor ? <div className="mt-0.5 text-xs text-gray-500">{f.reintentadoPor}{f.reintentadoEn ? ` · ${hace(f.reintentadoEn)}` : ""}</div> : null}</td>
              <td className="p-3">
                {abierto(f) ? (
                  <div className="flex justify-end gap-2">
                    <Button label="Descartar" variant="secondary" disabled={ocupado} onClick={() => void waFalloDescartar(corredoraId, f.id)} />
                    <Button label={ocupado ? "Reintentando…" : "Reintentar"} disabled={ocupado} onClick={() => void waFalloReintentar(corredoraId, f.id)} />
                  </div>
                ) : null}
              </td>
            </tr>
          );
        })}</tbody></table></div>
    </div>
  );
}

function Vista({ corredoraId, nombre }: { corredoraId: string; nombre: string }) {
  const q = useSearchParams();
  const tab = q.get("t") === "problemas" ? "problemas" : "conversaciones";
  const tel = q.get("tel") ?? "";
  const base = `/whatsapp?c=${corredoraId}&n=${encodeURIComponent(nombre)}`;
  const { resumen: r, clientes, fallos, onLoading, error, waResumen, waClientes, waFallos } = useWhatsapp();
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState("");

  useEffect(() => { void waResumen(corredoraId); void waFallos(corredoraId); }, [corredoraId, waResumen, waFallos]);
  // al buscar se espera un instante para no llamar a la API en cada letra
  useEffect(() => {
    const t = setTimeout(() => void waClientes(corredoraId, texto, "todos"), texto ? 300 : 0);
    return () => clearTimeout(t);
  }, [corredoraId, texto, waClientes]);
  const visibles = useMemo(() => clientes.filter((c) => coincide(c, filtro)), [clientes, filtro]);

  const p = r?.problemas;
  const nFallos = fallos.filter((x) => x.estado === "pendiente" || x.estado === "fallido_de_nuevo" || x.estado === "reintentando").length;
  const nProblemas = r ? p!.enviosFallidos.length + p!.mensajesSinTomar.length + p!.vinculosPendientes.length + nFallos : 0;

  return (
    <section className="flex flex-col gap-4">
      <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="whatsapp" titulo={`WhatsApp de ${nombre}`} />

      {r ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ["Conversaciones (7 días)", String(r.hilos7d), ""],
            ["Asistente en pausa", String(r.pausados), r.pausados ? "text-amber-600" : ""],
            ["Celulares vinculados", `${r.vinculos.activos} de ${r.vinculos.total}`, ""],
            ["Envíos fallidos (7 días)", String(r.programados7d.fallidos + r.programados7d.noEntregados), r.programados7d.fallidos + r.programados7d.noEntregados ? "text-red-600" : ""],
          ].map(([t, v, c]) => (
            <div key={t} className="rounded-lg border border-gray-200 p-3 dark:border-white/10"><p className="text-xs text-gray-500">{t}</p><p className={`text-xl font-bold ${c}`}>{v}</p></div>
          ))}
        </div>
      ) : null}

      <nav className="flex gap-1 border-b border-gray-200 dark:border-white/10">
        {([["conversaciones", "Conversaciones con clientes"], ["problemas", `Problemas${nProblemas ? ` (${nProblemas})` : ""}`]] as const).map(([t, texto]) => (
          <Link key={t} href={`${base}&t=${t}`} className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t ? "border-indigo-600 text-indigo-700 dark:text-indigo-300" : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"}`}>{texto}</Link>
        ))}
      </nav>
      <ErrorMessage message={error} />

      {tab === "conversaciones" && (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <div className="flex flex-col gap-2">
            <InputText id="buscar" label="Buscar" placeholder="Nombre o teléfono" value={texto} onChange={(e) => setTexto(e.target.value)} />
            <Select id="filtro" label="Mostrar" value={filtro} onChange={(e) => setFiltro(e.target.value)} opciones={FILTROS} />
            <div className="flex max-h-[62vh] flex-col gap-1 overflow-y-auto">
              {onLoading && !clientes.length ? <Spinner /> : null}
              {!onLoading && !visibles.length ? <p className="text-sm text-gray-500">No hay conversaciones con estos filtros.</p> : null}
              {visibles.map((c) => (
                <Link key={c.telefono} href={`${base}&t=conversaciones&tel=${c.telefono}`} className={`rounded-lg border p-3 text-sm hover:bg-gray-50 dark:hover:bg-white/5 ${tel === c.telefono ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40" : "border-gray-200 dark:border-white/10"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <b className="truncate">{c.nombre || telefonoTxt(`56${c.telefono}`)}</b>
                    {c.pausaHasta ? <Badge tono="amarillo">En pausa</Badge> : null}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {c.asistente ? <Badge tono="verde">{c.asistente}</Badge> : null}
                    {c.roles.map((x) => <Badge key={x}>{ROL[x] ?? x}</Badge>)}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-gray-500">{c.ultimo ? `${c.ultimo.de === "cliente" ? "Cliente" : "Asistente"}: ${c.ultimo.texto}` : "Sin mensajes guardados"}</p>
                  <p className="mt-1 text-xs text-gray-400">{hace(c.actualizado)}</p>
                </Link>
              ))}
            </div>
          </div>
          <div className="min-w-0 rounded-lg border border-gray-200 p-4 dark:border-white/10">
            {tel ? <Detalle corredoraId={corredoraId} nombre={nombre} telefono={tel} /> : <p className="text-sm text-gray-500">Elige una conversación para leerla. Desde aquí puedes pausar al asistente en un número si está respondiendo mal, o reportar el problema.</p>}
          </div>
        </div>
      )}

      {tab === "problemas" && r && (
        <div className="flex flex-col gap-5">
          <Fallos corredoraId={corredoraId} fallos={fallos} />
          {!nProblemas ? <p className="text-sm text-gray-500">Sin problemas a la vista: no hay envíos fallidos, mensajes sin atender ni vínculos pendientes.</p> : null}
          {p!.enviosFallidos.length ? (
            <div>
              <h2 className="mb-2 text-base font-semibold">Mensajes programados que no salieron (7 días)</h2>
              <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10"><table className="w-full text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5"><tr><th className="p-3">Cuándo</th><th className="p-3">De</th><th className="p-3">Para</th><th className="p-3">Resultado</th><th className="p-3">Mensaje</th></tr></thead>
                <tbody>{p!.enviosFallidos.map((e) => (
                  <tr key={e.id} className="border-t border-gray-100 align-top dark:border-white/5">
                    <td className="whitespace-nowrap p-3">{fechaHora(e.cuando)}</td><td className="p-3">{e.usuario}</td>
                    <td className="p-3">{e.nombre || "—"}<div className="text-xs text-gray-500">{telefonoTxt(e.telefono)}</div></td>
                    <td className="p-3"><Badge tono="rojo">{e.estado === "no_entregado" ? "No entregado" : "Falló"}</Badge>{e.motivo ? <div className="mt-0.5 text-xs text-gray-500">{e.motivo}</div> : null}</td>
                    <td className="p-3 text-xs text-gray-600 dark:text-gray-400">{e.texto}</td>
                  </tr>))}</tbody></table></div>
            </div>
          ) : null}
          {p!.mensajesSinTomar.length ? (
            <div>
              <h2 className="mb-2 text-base font-semibold">Mensajes de ejecutivos sin atender (más de 10 min)</h2>
              <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10"><table className="w-full text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5"><tr><th className="p-3">Desde</th><th className="p-3">Ejecutivo</th><th className="p-3">Mensaje</th></tr></thead>
                <tbody>{p!.mensajesSinTomar.map((m) => (
                  <tr key={m.id} className="border-t border-gray-100 align-top dark:border-white/5"><td className="whitespace-nowrap p-3">{hace(m.desde)}</td><td className="p-3">{m.usuario}</td><td className="p-3 text-xs text-gray-600 dark:text-gray-400">{m.texto}</td></tr>))}</tbody></table></div>
            </div>
          ) : null}
          {p!.vinculosPendientes.length ? (
            <div>
              <h2 className="mb-2 text-base font-semibold">Celulares con el código sin confirmar</h2>
              <ul className="flex flex-col gap-1 text-sm">{p!.vinculosPendientes.map((v) => <li key={v.usuarioId}>{v.usuario}{v.telefono ? <span className="text-gray-500"> · {telefonoTxt(v.telefono)}</span> : null}</li>)}</ul>
            </div>
          ) : null}
          <div className="flex justify-end"><Link href={rutaReportar({ titulo: `Problema de WhatsApp en ${nombre}`, modulo: "whatsapp", corredoraId, corredora: nombre, enlace: `${base}&t=problemas` })} className="rounded-md bg-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-300 dark:bg-white/10 dark:text-gray-100 dark:hover:bg-white/20">Reportar un problema</Link></div>
        </div>
      )}
    </section>
  );
}

function Raiz() {
  const q = useSearchParams();
  const c = q.get("c") ?? "";
  return c ? <Vista corredoraId={c} nombre={q.get("n") ?? ""} /> : <IrACorredoras />;
}

export default function Whatsapp() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
