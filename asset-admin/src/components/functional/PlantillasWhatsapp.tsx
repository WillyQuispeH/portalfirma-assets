"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAdmin } from "@/store/hooks/useAdmin.hook";
import type { IPlantillaCuenta, IPlantillaMeta } from "@/store/interfaces/admin.interface";
import CorredoraNav from "@/components/layout/CorredoraNav";
import IrACorredoras from "@/components/layout/IrACorredoras";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import InputText from "@/components/ui/InputText";
import Select from "@/components/ui/Select";
import Textarea from "@/components/ui/Textarea";

const ESTADO: Record<string, { txt: string; tono: "gris" | "verde" | "amarillo" | "rojo" }> = {
  SIN_ENVIAR: { txt: "Sin enviar", tono: "gris" },
  PENDING: { txt: "En revisión", tono: "amarillo" },
  IN_APPEAL: { txt: "En apelación", tono: "amarillo" },
  APPROVED: { txt: "Aprobada", tono: "verde" },
  REJECTED: { txt: "Rechazada", tono: "rojo" },
  PAUSED: { txt: "Pausada", tono: "rojo" },
  DISABLED: { txt: "Desactivada", tono: "rojo" },
  LIMIT_EXCEEDED: { txt: "Sobre el límite", tono: "rojo" },
};
const estado = (e: string) => ESTADO[e] ?? { txt: e || "—", tono: "gris" as const };
const REENVIABLE = ["REJECTED", "PAUSED", "DISABLED"];
const REFRESCO_MS = 30_000;

/** el texto de una plantilla, con sus variables y botones */
function Texto({ cuerpo, botones, variables }: { cuerpo: string; botones: string[]; variables?: string[] }) {
  return (
    <div className="mt-1 rounded-md bg-gray-50 p-2 text-xs dark:bg-white/5">
      <p className="whitespace-pre-wrap">{cuerpo || "—"}</p>
      {variables?.length || botones.length ? (
        <p className="mt-1 text-gray-500">
          {variables?.length ? `Variables: ${variables.map((v, i) => `{{${i + 1}}} ${v}`).join(" · ")}` : ""}
          {variables?.length && botones.length ? " · " : ""}
          {botones.length ? `Botones: ${botones.join(", ")}` : ""}
        </p>
      ) : null}
    </div>
  );
}

function NuevaPropia({ corredoraId, alCerrar }: { corredoraId: string; alCerrar: () => void }) {
  const { adminCrearPlantillaPropia, onSaving, error } = useAdmin();
  const [d, setD] = useState({ nombre: "", categoria: "UTILITY" as "UTILITY" | "MARKETING", cuerpo: "", ejemplos: [] as string[], botones: "" });
  const n = new Set([...d.cuerpo.matchAll(/\{\{(\d+)\}\}/g)].map((m) => m[1])).size;
  const ejemplos = Array.from({ length: n }, (_, i) => d.ejemplos[i] ?? "");
  const botones = d.botones.split("\n").map((x) => x.trim()).filter(Boolean);
  const listo = /^[a-z0-9_]{1,60}$/.test(d.nombre) && d.cuerpo.trim().length >= 10 && ejemplos.every((e) => e.trim());

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!confirm(`¿Enviar «${d.nombre}» a revisión de Meta?\n\nQueda en la cuenta de WhatsApp de la corredora. Una vez enviada, el nombre no se puede reutilizar si se borra.`)) return;
    if (await adminCrearPlantillaPropia(corredoraId, { nombre: d.nombre, categoria: d.categoria, cuerpo: d.cuerpo.trim(), ejemplos: ejemplos.map((x) => x.trim()), botones })) alCerrar();
  };

  return (
    <form onSubmit={enviar} className="flex flex-col gap-3 rounded-lg border border-gray-200 p-4 dark:border-white/10">
      <div>
        <h2 className="text-base font-semibold">Nueva plantilla de la corredora</h2>
        <p className="text-xs text-gray-500">Para promociones, avisos u otros mensajes propios. Meta la revisa antes de dejarla usar.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <InputText id="npNombre" label="Nombre (minúsculas, números y _)" placeholder="promo_verano" value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} autoComplete="off" />
        <Select id="npCategoria" label="Categoría" value={d.categoria} onChange={(e) => setD({ ...d, categoria: e.target.value as "UTILITY" | "MARKETING" })}
          opciones={[["UTILITY", "Utilidad (avisos y seguimiento)"], ["MARKETING", "Marketing (promociones)"]]} />
      </div>
      <Textarea id="npCuerpo" label="Texto (hasta 1024 caracteres; variables {{1}}, {{2}}…; no puede empezar ni terminar con una variable)" value={d.cuerpo} maxLength={1024}
        onChange={(e) => setD({ ...d, cuerpo: e.target.value })} placeholder="Hola {{1}}, aprovecha {{2}} esta semana en nuestras propiedades." />
      {n ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {ejemplos.map((v, i) => (
            <InputText key={i} id={`npEj${i}`} label={`Ejemplo de {{${i + 1}}} (Meta lo pide)`} value={v} onChange={(e) => { const x = [...ejemplos]; x[i] = e.target.value; setD({ ...d, ejemplos: x }); }} autoComplete="off" />
          ))}
        </div>
      ) : null}
      <Textarea id="npBotones" label="Botones de respuesta rápida (opcional; uno por línea, hasta 3)" value={d.botones} className="min-h-16" onChange={(e) => setD({ ...d, botones: e.target.value })} />
      <ErrorMessage message={error} />
      <div className="flex justify-end gap-2">
        <Button label="Cancelar" variant="ghost" onClick={alCerrar} />
        <Button label={onSaving ? "Enviando…" : "Enviar a revisión"} type="submit" disabled={!listo || onSaving || botones.length > 3} />
      </div>
    </form>
  );
}

function Vista({ corredoraId, nombre }: { corredoraId: string; nombre: string }) {
  const { plantillasWa: w, onLoading, onSaving, error, aviso, adminPlantillasWa, adminEnviarPlantillas, adminReenviarPlantilla, adminBorrarPlantilla } = useAdmin();
  const [ver, setVer] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);
  useEffect(() => { void adminPlantillasWa(corredoraId); }, [corredoraId, adminPlantillasWa]);
  // mientras Meta revisa, el estado se actualiza solo
  const enRevision = !!w && (w.plantillas.some((p) => ["PENDING", "IN_APPEAL"].includes(p.estado)) || w.propias.some((p) => ["PENDING", "IN_APPEAL"].includes(p.estado)));
  useEffect(() => {
    if (!enRevision) return;
    const t = setInterval(() => void adminPlantillasWa(corredoraId, true), REFRESCO_MS);
    return () => clearInterval(t);
  }, [enRevision, corredoraId, adminPlantillasWa]);

  const cabecera = <CorredoraNav corredoraId={corredoraId} nombre={nombre} actual="plantillas-whatsapp" titulo={`Plantillas de WhatsApp de ${nombre}`} />;
  if (!w) return <section className="flex flex-col gap-4">{cabecera}<ErrorMessage message={error} />{onLoading ? <Spinner /> : null}</section>;
  if (w.mensajeria !== "CANALES")
    return <section className="flex flex-col gap-4">{cabecera}<p className="rounded-md bg-gray-50 p-3 text-sm text-gray-600 dark:bg-white/5 dark:text-gray-300">Esta corredora usa wechatia: sus plantillas se administran en el panel de wechatia. Para pasarla a Meta propio, cámbialo en <Link className="text-indigo-600 hover:underline dark:text-indigo-400" href={`/integraciones?c=${corredoraId}&n=${encodeURIComponent(nombre)}`}>Integraciones</Link>.</p></section>;
  if (!w.waba)
    return <section className="flex flex-col gap-4">{cabecera}<p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">Todavía no tiene un WhatsApp conectado. Conéctalo en <Link className="font-medium underline" href={`/integraciones?c=${corredoraId}&n=${encodeURIComponent(nombre)}`}>Integraciones</Link>: las plantillas se envían a la cuenta de WhatsApp de la corredora.</p></section>;

  const faltan = w.plantillas.filter((p) => p.estado === "SIN_ENVIAR");
  const aprobadas = w.plantillas.filter((p) => p.estado === "APPROVED").length;

  const enviarFaltan = () => {
    if (!faltan.length) return;
    if (confirm(`¿Enviar a revisión de Meta ${faltan.length} plantilla${faltan.length === 1 ? "" : "s"} para ${nombre}?\n\nQuedan en la cuenta de WhatsApp Business de la corredora. Una vez enviadas, el nombre no se puede reutilizar si se borran.`))
      void adminEnviarPlantillas(corredoraId, faltan.map((p) => p.nombre));
  };
  const reenviar = (p: IPlantillaMeta) => {
    if (confirm(`¿Volver a enviar «${p.titulo}» a revisión?\n\nSe envía con el texto actual del catálogo y un nombre nuevo (${p.nombreMeta ?? p.nombre}_v…): Meta no deja reusar el nombre de una plantilla rechazada. Asset la usará cuando quede aprobada.`))
      void adminReenviarPlantilla(corredoraId, p.nombreMeta ?? p.nombre);
  };
  const borrar = (n: string) => {
    if (confirm(`¿Borrar la plantilla «${n}» de la cuenta de WhatsApp de ${nombre}?\n\nSe borra en todos sus idiomas y Meta no deja volver a crear ese nombre por un tiempo. Si es una de Asset, el envío dejará de usarla.`))
      void adminBorrarPlantilla(corredoraId, n);
  };

  const fila = (p: IPlantillaCuenta, titulo?: string) => {
    const e = estado(p.estado);
    return (
      <div key={p.nombre} className="flex flex-col gap-1 p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium">{titulo ?? p.nombre}{titulo ? <span className="ml-2 font-mono text-xs font-normal text-gray-500">{p.nombre}</span> : null} <span className="text-xs font-normal text-gray-500">{p.categoria === "MARKETING" ? "Marketing" : p.categoria === "UTILITY" ? "Utilidad" : p.categoria}</span></p>
          <div className="flex items-center gap-2">
            <Badge tono={e.tono}>{e.txt}</Badge>
            <button type="button" className="text-xs text-indigo-600 hover:underline dark:text-indigo-400" onClick={() => setVer(ver === p.nombre ? null : p.nombre)}>{ver === p.nombre ? "Ocultar texto" : "Ver texto"}</button>
            <button type="button" className="text-xs text-red-600 hover:underline disabled:opacity-50" disabled={onSaving} onClick={() => borrar(p.nombre)}>Borrar</button>
          </div>
        </div>
        {p.motivo ? <p className="text-xs text-red-600">Motivo del rechazo: {p.motivo}</p> : null}
        {ver === p.nombre ? <Texto cuerpo={p.cuerpo} botones={p.botones} /> : null}
      </div>
    );
  };

  return (
    <section className="flex flex-col gap-4">
      {cabecera}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-500">Las plantillas son de la cuenta de WhatsApp Business de {nombre} ({w.waba.nombre ?? w.waba.id}). {enRevision ? "Meta las está revisando: el estado se actualiza solo." : ""}</p>
        <div className="flex gap-2">
          <Button label={onLoading ? "Actualizando…" : "Actualizar"} variant="secondary" disabled={onLoading} onClick={() => void adminPlantillasWa(corredoraId)} />
          {!nueva ? <Button label="Nueva plantilla propia" variant="secondary" onClick={() => setNueva(true)} /> : null}
          <Button label={onSaving ? "Enviando…" : faltan.length ? `Enviar a revisión (${faltan.length})` : "Todas enviadas"} disabled={onSaving || !faltan.length} onClick={enviarFaltan} />
        </div>
      </div>
      <ErrorMessage message={error} />
      {aviso ? <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300">{aviso}</p> : null}
      {nueva ? <NuevaPropia corredoraId={corredoraId} alCerrar={() => setNueva(false)} /> : null}

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Plantillas de Asset ({aprobadas} de {w.plantillas.length} aprobadas)</h2>
        <div className="flex flex-col divide-y divide-gray-100 rounded-md border border-gray-200 dark:divide-white/5 dark:border-white/10">
          {w.plantillas.map((p) => {
            const e = estado(p.estado);
            const vs = w.versiones[p.nombre] ?? [];
            const abierta = ver === p.nombre;
            return (
              <div key={p.nombre} className="flex flex-col gap-1 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{p.titulo} <span className="font-mono text-xs font-normal text-gray-500">{p.nombreMeta ?? p.nombre}</span></p>
                  <div className="flex items-center gap-2">
                    <Badge tono={e.tono}>{e.txt}</Badge>
                    <button type="button" className="text-xs text-indigo-600 hover:underline dark:text-indigo-400" onClick={() => setVer(abierta ? null : p.nombre)}>{abierta ? "Ocultar" : "Ver texto"}</button>
                    {REENVIABLE.includes(p.estado) ? <Button label="Reenviar" variant="secondary" disabled={onSaving} onClick={() => reenviar(p)} /> : null}
                    {p.nombreMeta ? <button type="button" className="text-xs text-red-600 hover:underline disabled:opacity-50" disabled={onSaving} onClick={() => borrar(p.nombreMeta as string)}>Borrar</button> : null}
                  </div>
                </div>
                <p className="text-xs text-gray-500">{p.uso}</p>
                {p.motivo ? <p className="text-xs text-red-600">Motivo del rechazo: {p.motivo}</p> : null}
                {abierta ? (
                  <>
                    <Texto cuerpo={p.cuerpo} botones={p.botones} variables={p.variables} />
                    {vs.length ? (
                      <div className="mt-1 text-xs text-gray-500">
                        Versiones en Meta: {vs.map((v) => `${v.nombre} (${estado(v.estado).txt.toLowerCase()})`).join(" · ")}
                      </div>
                    ) : <p className="mt-1 text-xs text-gray-500">Todavía no está en la cuenta de la corredora.</p>}
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Plantillas propias de la corredora ({w.propias.length})</h2>
        {w.propias.length ? (
          <div className="flex flex-col divide-y divide-gray-100 rounded-md border border-gray-200 dark:divide-white/5 dark:border-white/10">{w.propias.map((p) => fila(p))}</div>
        ) : <p className="text-sm text-gray-500">No tiene plantillas propias. «Nueva plantilla propia» crea una y la envía a revisión.</p>}
      </div>
    </section>
  );
}

function Raiz() {
  const q = useSearchParams();
  const c = q.get("c") ?? "";
  return c ? <Vista corredoraId={c} nombre={q.get("n") ?? ""} /> : <IrACorredoras />;
}

export default function PlantillasWhatsapp() {
  return <Suspense fallback={<Spinner />}><Raiz /></Suspense>;
}
