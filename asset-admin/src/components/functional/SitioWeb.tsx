"use client";

// El sitio web de una corredora (API pública /v1/publico): soporte crea y revoca sus llaves, autoriza los dominios y
// elige si se publican todas las propiedades disponibles. La llave completa se muestra una sola vez, al crearla.
import { useCallback, useEffect, useState } from "react";
import { sitioWebService as svc, type ISitioWeb } from "@/store/services/sitio-web.service";
import { mensajeDe } from "@/utils/api";
import { fechaHora } from "@/utils/formato";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import InputText from "@/components/ui/InputText";
import Select from "@/components/ui/Select";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";

const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); } catch { /* sin portapapeles */ } };

export default function SitioWeb({ corredoraId, nombre }: { corredoraId: string; nombre: string }) {
  const [e, setE] = useState<ISitioWeb | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [dominios, setDominios] = useState("");
  const [nueva, setNueva] = useState({ nombre: "", tipo: "publica" as "publica" | "secreta" });
  const [creada, setCreada] = useState<string | null>(null);

  const tomar = (d: ISitioWeb) => { setE(d); setDominios(d.dominios.join(", ")); };
  const correr = useCallback(async (fn: () => Promise<ISitioWeb>) => {
    setOcupado(true); setError("");
    try { const d = await fn(); tomar(d); return d; } catch (x) { setError(mensajeDe(x)); return null; } finally { setOcupado(false); }
  }, []);
  useEffect(() => {
    svc.ver(corredoraId).then(tomar, (x: unknown) => setError(mensajeDe(x)));
  }, [corredoraId]);

  const lista = dominios.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
  if (!e) return error ? <ErrorMessage message={error} /> : <Spinner />;
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-gray-200 p-4 dark:border-white/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Sitio web de {nombre} <Badge tono={e.llaves.length ? "verde" : "gris"}>{e.llaves.length ? `${e.llaves.length} ${e.llaves.length === 1 ? "llave" : "llaves"}` : "Sin llaves"}</Badge></h2>
          <p className="text-xs text-gray-500">{e.propiedades} propiedades publicadas en su web · API <code>{e.api}</code></p>
        </div>
        <div className="flex gap-2">
          <a className="rounded-md bg-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-300 dark:bg-white/10 dark:text-gray-100" href={e.documentacion} target="_blank" rel="noreferrer">Documentación</a>
          <Button label="Recargar" variant="secondary" disabled={ocupado} onClick={() => void correr(() => svc.ver(corredoraId))} />
        </div>
      </div>
      <ErrorMessage message={error} />

      <div className="overflow-x-auto rounded-md border border-gray-200 dark:border-white/10">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5"><tr><th className="p-2">Llave</th><th className="p-2">Tipo</th><th className="p-2">Empieza con</th><th className="p-2">Creada</th><th className="p-2" /></tr></thead>
          <tbody>
            {e.llaves.map((l) => (
              <tr key={l.id} className="border-t border-gray-100 dark:border-white/5">
                <td className="p-2 font-medium">{l.nombre}</td>
                <td className="p-2"><Badge tono={l.tipo === "publica" ? "indigo" : "gris"}>{l.tipo === "publica" ? "Pública" : "Secreta"}</Badge></td>
                <td className="p-2 font-mono text-xs">{l.prefijo}…</td>
                <td className="p-2 text-xs text-gray-500">{fechaHora(l.creada)}</td>
                <td className="p-2 text-right">
                  <Button label="Revocar" variant="ghost" disabled={ocupado}
                    onClick={() => { if (confirm(`¿Revocar la llave «${l.nombre}» de ${nombre}?\n\nLa web que la use deja de mostrar las propiedades en menos de un minuto.`)) void correr(() => svc.revocar(corredoraId, l.id)); }} />
                </td>
              </tr>
            ))}
            {!e.llaves.length ? <tr><td className="p-2 text-gray-500" colSpan={5}>Todavía no tiene llaves.</td></tr> : null}
          </tbody>
        </table>
      </div>

      <form className="flex flex-wrap items-end justify-end gap-2"
        onSubmit={async (ev) => { ev.preventDefault(); const d = await correr(() => svc.crear(corredoraId, nueva.nombre.trim(), nueva.tipo)); if (d?.llave) { setCreada(d.llave); setNueva({ nombre: "", tipo: nueva.tipo }); } }}>
        <div className="min-w-[200px] flex-1"><InputText id="swNombre" label="Nueva llave" placeholder="Web principal" maxLength={60} value={nueva.nombre} onChange={(ev) => setNueva({ ...nueva, nombre: ev.target.value })} /></div>
        <Select id="swTipo" label="Tipo" value={nueva.tipo} onChange={(ev) => setNueva({ ...nueva, tipo: ev.target.value as "publica" | "secreta" })}
          opciones={[["publica", "Pública (navegador)"], ["secreta", "Secreta (servidor)"]]} />
        <Button type="submit" label="Crear llave" disabled={ocupado || !nueva.nombre.trim()} />
      </form>

      {creada ? (
        <div className="flex flex-col gap-2 rounded-md bg-emerald-50 p-3 text-sm dark:bg-emerald-900/30">
          <p>Llave creada. Cópiala ahora y mándasela a quien programa la web: no se vuelve a mostrar.</p>
          <input readOnly value={creada} onFocus={(ev) => ev.currentTarget.select()} className="w-full rounded-md border border-gray-300 bg-transparent px-2 py-1.5 font-mono text-xs dark:border-white/20" />
          <div className="flex justify-end gap-2">
            <Button label="Listo" variant="secondary" onClick={() => setCreada(null)} />
            <Button label="Copiar" onClick={() => void copiar(creada)} />
          </div>
        </div>
      ) : null}

      <form className="flex flex-wrap items-end justify-end gap-2" onSubmit={(ev) => { ev.preventDefault(); void correr(() => svc.ajustar(corredoraId, { dominios: lista })); }}>
        <div className="min-w-[260px] flex-1"><InputText id="swDominios" label="Dominios autorizados (separados por coma)" placeholder="micorredora.cl, *.micorredora.cl" value={dominios} onChange={(ev) => setDominios(ev.target.value)} /></div>
        <Button type="submit" label="Guardar dominios" disabled={ocupado || lista.join(",") === e.dominios.join(",")} />
      </form>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={e.publicarTodo} disabled={ocupado} onChange={() => void correr(() => svc.ajustar(corredoraId, { publicarTodo: !e.publicarTodo }))} />
        Publicar todas las propiedades disponibles <span className="text-xs text-gray-500">(apagado: solo las que publiquen en Publicar › Sitio web)</span>
      </label>
    </div>
  );
}
