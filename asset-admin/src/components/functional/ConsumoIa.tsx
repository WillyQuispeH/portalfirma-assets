"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useIa } from "@/store/hooks/useIa.hook";
import type { IIaAudio, IIaCifras, IIaTranscripcion } from "@/store/interfaces/soporte.interface";
import Spinner from "@/components/ui/Spinner";
import ErrorMessage from "@/components/ui/ErrorMessage";
import Badge from "@/components/ui/Badge";
import Select from "@/components/ui/Select";

const PERIODOS: [string, string][] = [["1", "Hoy y ayer"], ["7", "Últimos 7 días"], ["30", "Últimos 30 días"], ["90", "Últimos 90 días"], ["", "Todo el historial"]];
const n = (v: number) => v.toLocaleString("es-CL");
const dia = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const th = "p-3 text-right";
const claveTxt = (c: string | null) => c ?? "sin registrar (antes de este registro)";

/** la parte de una cifra respecto del mayor, para la barra */
const Barra = ({ valor, max }: { valor: number; max: number }) => (
  <div className="h-1.5 w-24 rounded-full bg-gray-100 dark:bg-white/10">
    <div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${max ? Math.max(2, Math.round((valor / max) * 100)) : 0}%` }} />
  </div>
);

function Cifras({ c }: { c: IIaCifras }) {
  return (
    <>
      <td className="p-3 text-right tabular-nums">{n(c.llamadas)}</td>
      <td className="p-3 text-right tabular-nums">{n(c.entrada)}</td>
      <td className="p-3 text-right tabular-nums">{n(c.salida)}</td>
      <td className="p-3 text-right tabular-nums text-gray-500">{n(c.cacheLectura + c.cacheEscritura)}</td>
      <td className="p-3 text-right font-semibold tabular-nums">{n(c.tokens)}</td>
    </>
  );
}

const Cabecera = ({ primera }: { primera: string }) => (
  <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5">
    <tr><th className="p-3 text-left">{primera}</th><th className={th}>Llamadas</th><th className={th}>Entrada</th><th className={th}>Salida</th><th className={th}>Caché</th><th className={th}>Tokens</th></tr>
  </thead>
);
const Tabla = ({ children }: { children: ReactNode }) => (
  <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-white/10"><table className="w-full text-left text-sm">{children}</table></div>
);
const Titulo = ({ children, nota }: { children: string; nota?: string }) => (
  <h2 className="text-sm font-semibold">{children} {nota ? <span className="font-normal text-gray-500">{nota}</span> : null}</h2>
);

function Total({ c }: { c: IIaCifras }) {
  const celdas: [string, number][] = [["Tokens", c.tokens], ["Llamadas", c.llamadas], ["Entrada", c.entrada], ["Salida", c.salida], ["Caché", c.cacheLectura + c.cacheEscritura]];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {celdas.map(([t, v]) => (
        <div key={t} className="rounded-lg border border-gray-200 p-3 dark:border-white/10">
          <p className="text-xs uppercase text-gray-500">{t}</p>
          <p className="text-xl font-bold tabular-nums">{n(v)}</p>
        </div>
      ))}
    </div>
  );
}

function PorDia({ filas }: { filas: ({ dia: string } & IIaCifras)[] }) {
  if (!filas.length) return null;
  const max = Math.max(...filas.map((f) => f.tokens), 1);
  return (
    <div className="flex flex-col gap-2">
      <Titulo nota="(tokens por día, hora de Chile)">Consumo por día</Titulo>
      <div className="flex h-32 items-end gap-1 overflow-x-auto rounded-lg border border-gray-200 p-3 dark:border-white/10">
        {filas.map((f) => (
          <div key={f.dia} className="flex min-w-6 flex-1 flex-col items-center justify-end gap-1" title={`${dia(f.dia)}: ${n(f.tokens)} tokens, ${n(f.llamadas)} llamadas`}>
            <div className="w-full rounded-t bg-indigo-500" style={{ height: `${Math.max(2, Math.round((f.tokens / max) * 80))}px` }} />
            <span className="text-[10px] text-gray-400">{dia(f.dia)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---- transcripción de audios (AssemblyAI / OpenAI): segundos de audio y costo estimado, aparte de los tokens
const minutos = (s: number) => (s < 60 ? `${s} s` : `${(s / 60).toLocaleString("es-CL", { maximumFractionDigits: 1 })} min`);
const usd = (v: number) => `US$ ${v.toLocaleString("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: v < 1 ? 4 : 2 })}`;
const fechaCorta = (f: string) => new Date(f).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const CabeceraAudio = ({ primera }: { primera: string }) => (
  <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5">
    <tr><th className="p-3 text-left">{primera}</th><th className={th}>Peticiones</th><th className={th}>Audio</th><th className={th}>Tokens</th><th className={th}>Costo est.</th></tr>
  </thead>
);
const CifrasAudio = ({ c }: { c: IIaAudio }) => (
  <>
    <td className="p-3 text-right tabular-nums">{n(c.llamadas)}</td>
    <td className="p-3 text-right tabular-nums">{minutos(c.segundos)}</td>
    <td className="p-3 text-right tabular-nums text-gray-500">{c.tokens ? n(c.tokens) : "—"}</td>
    <td className="p-3 text-right font-semibold tabular-nums">{usd(c.costoUsd)}</td>
  </>
);

function Transcripcion({ t, general }: { t: IIaTranscripcion; general?: boolean }) {
  const [verTodas, setVerTodas] = useState(false);
  const ultimas = verTodas ? t.ultimas : t.ultimas.slice(0, 15);
  return (
    <div className="flex flex-col gap-4 border-t border-gray-200 pt-5 dark:border-white/10">
      <div>
        <h2 className="text-lg font-bold">Transcripción de audios</h2>
        <p className="text-sm text-gray-500">Notas de voz de WhatsApp, dictado y actas (AssemblyAI; OpenAI solo de respaldo). Se cobra por minuto de audio: no se suma a los tokens de arriba.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([["Peticiones", n(t.total.llamadas)], ["Audio", minutos(t.total.segundos)], ["Tokens (OpenAI)", t.total.tokens ? n(t.total.tokens) : "—"], ["Costo estimado", usd(t.total.costoUsd)]] as [string, string][]).map(([k, v]) => (
          <div key={k} className="rounded-lg border border-gray-200 p-3 dark:border-white/10">
            <p className="text-xs uppercase text-gray-500">{k}</p>
            <p className="text-xl font-bold tabular-nums">{v}</p>
          </div>
        ))}
      </div>
      {!t.total.llamadas ? <p className="text-sm text-gray-500">Todavía no hay audios transcritos en este período.</p> : (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Titulo>Por proveedor y modelo</Titulo>
              <Tabla>
                <CabeceraAudio primera="Modelo" />
                <tbody>{t.modelos.map((m) => <tr key={`${m.modelo}|${m.clave}`} className="border-t border-gray-100 dark:border-white/5"><td className="p-3 font-mono text-xs">{m.modelo}<div className="text-gray-400">{claveTxt(m.clave)}</div></td><CifrasAudio c={m} /></tr>)}</tbody>
              </Tabla>
            </div>
            <div className="flex flex-col gap-2">
              <Titulo nota="(de dónde vino el audio)">Por origen</Titulo>
              <Tabla>
                <CabeceraAudio primera="Origen" />
                <tbody>{t.usos.map((u) => <tr key={u.uso} className="border-t border-gray-100 dark:border-white/5"><td className="p-3 font-mono text-xs">{u.uso}</td><CifrasAudio c={u} /></tr>)}</tbody>
              </Tabla>
            </div>
          </div>
          {general && t.corredoras.length ? (
            <div className="flex flex-col gap-2">
              <Titulo>Por corredora</Titulo>
              <Tabla>
                <CabeceraAudio primera="Corredora" />
                <tbody>{t.corredoras.map((c) => <tr key={c.corredoraId} className="border-t border-gray-100 dark:border-white/5"><td className="p-3"><Link href={`/ia?c=${c.corredoraId}`} className="font-medium text-indigo-700 hover:underline dark:text-indigo-300">{c.nombre}</Link></td><CifrasAudio c={c} /></tr>)}</tbody>
              </Tabla>
            </div>
          ) : null}
          <div className="flex flex-col gap-2">
            <Titulo nota={`(las ${t.ultimas.length} más recientes del período)`}>Peticiones</Titulo>
            <Tabla>
              <thead className="bg-gray-50 text-xs uppercase text-gray-500 dark:bg-white/5">
                <tr><th className="p-3 text-left">Fecha</th>{general ? <th className="p-3 text-left">Corredora</th> : null}<th className="p-3 text-left">Usuario</th><th className="p-3 text-left">Origen</th><th className="p-3 text-left">Modelo</th><th className={th}>Audio</th><th className={th}>Costo est.</th></tr>
              </thead>
              <tbody>
                {ultimas.map((x) => (
                  <tr key={x.id} className="border-t border-gray-100 dark:border-white/5">
                    <td className="p-3 whitespace-nowrap tabular-nums">{fechaCorta(x.fecha)}</td>
                    {general ? <td className="p-3">{x.corredora}</td> : null}
                    <td className="p-3">{x.usuario ?? <span className="text-gray-500">Sistema</span>}</td>
                    <td className="p-3 font-mono text-xs">{x.uso}</td>
                    <td className="p-3 font-mono text-xs">{x.modelo}</td>
                    <td className="p-3 text-right tabular-nums">{x.segundos != null ? minutos(x.segundos) : `${n(x.tokens ?? 0)} tokens`}</td>
                    <td className="p-3 text-right tabular-nums">{usd(x.costoUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </Tabla>
            {t.ultimas.length > 15 ? (
              <div className="flex justify-end"><button type="button" className="text-sm text-indigo-700 hover:underline dark:text-indigo-300" onClick={() => setVerTodas(!verTodas)}>{verTodas ? "Ver menos" : `Ver las ${t.ultimas.length}`}</button></div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

function General({ dias }: { dias: string }) {
  const { general: g, onLoading, error, iaGeneral } = useIa();
  useEffect(() => { void iaGeneral(dias ? Number(dias) : undefined); }, [dias, iaGeneral]);
  if (!g) return error ? <ErrorMessage message={error} /> : <Spinner />;
  const max = g.corredoras[0]?.tokens ?? 0;
  return (
    <div className="flex flex-col gap-5">
      <ErrorMessage message={error} />
      {onLoading ? <Spinner /> : null}
      <Total c={g.total} />
      <PorDia filas={g.porDia} />
      <div className="flex flex-col gap-2">
        <Titulo nota="(toque una para ver qué usuario consume)">Por corredora</Titulo>
        {g.corredoras.length ? (
          <Tabla>
            <Cabecera primera="Corredora" />
            <tbody>
              {g.corredoras.map((c) => (
                <tr key={c.corredoraId} className="border-t border-gray-100 hover:bg-gray-50 dark:border-white/5 dark:hover:bg-white/5">
                  <td className="p-3">
                    <Link href={`/ia?c=${c.corredoraId}`} className="font-medium text-indigo-700 hover:underline dark:text-indigo-300">{c.nombre}</Link>
                    <div className="mt-1"><Barra valor={c.tokens} max={max} /></div>
                  </td>
                  <Cifras c={c} />
                </tr>
              ))}
            </tbody>
          </Tabla>
        ) : <p className="text-sm text-gray-500">Todavía no hay consumo registrado en este período.</p>}
      </div>
      <div className="flex flex-col gap-2">
        <Titulo nota="(solo los últimos caracteres de cada clave)">Por clave de la API</Titulo>
        <Tabla>
          <Cabecera primera="Clave" />
          <tbody>
            {g.claves.map((c) => (
              <tr key={c.clave ?? "-"} className="border-t border-gray-100 dark:border-white/5"><td className="p-3 font-mono text-xs">{claveTxt(c.clave)}</td><Cifras c={c} /></tr>
            ))}
          </tbody>
        </Tabla>
      </div>
      {g.transcripcion ? <Transcripcion t={g.transcripcion} general /> : null}
    </div>
  );
}

function DeCorredora({ id, dias }: { id: string; dias: string }) {
  const { corredora: d, onLoading, error, iaCorredora } = useIa();
  useEffect(() => { void iaCorredora(id, dias ? Number(dias) : undefined); }, [id, dias, iaCorredora]);
  if (!d || d.corredora.id !== id) return error ? <ErrorMessage message={error} /> : <Spinner />;
  const suma = (k: keyof IIaCifras) => d.usuarios.reduce((t, u) => t + u[k], 0);
  const maxU = d.usuarios[0]?.tokens ?? 0;
  return (
    <div className="flex flex-col gap-5">
      <ErrorMessage message={error} />
      {onLoading ? <Spinner /> : null}
      <Total c={{ llamadas: suma("llamadas"), entrada: suma("entrada"), salida: suma("salida"), cacheLectura: suma("cacheLectura"), cacheEscritura: suma("cacheEscritura"), tokens: suma("tokens") }} />
      <PorDia filas={d.porDia} />
      <div className="flex flex-col gap-2">
        <Titulo nota="(sin usuario = lo que hace el sistema por la corredora: Sofía y Tomás con clientes, análisis de leads, postventa…)">Por usuario</Titulo>
        <Tabla>
          <Cabecera primera="Usuario" />
          <tbody>
            {d.usuarios.map((u) => (
              <tr key={u.usuarioId ?? "sistema"} className="border-t border-gray-100 dark:border-white/5">
                <td className="p-3">
                  {u.usuarioId ? (
                    <>
                      <span className="font-medium">{u.nombre ?? "Usuario eliminado"}</span> {u.activo === false ? <Badge tono="amarillo">Inactivo</Badge> : null}
                      <div className="text-xs text-gray-500">{u.email}</div>
                    </>
                  ) : <span className="font-medium">Sistema <span className="font-normal text-gray-500">(sin usuario)</span></span>}
                  <div className="mt-1"><Barra valor={u.tokens} max={maxU} /></div>
                </td>
                <Cifras c={u} />
              </tr>
            ))}
          </tbody>
        </Tabla>
      </div>
      <div className="flex flex-col gap-2">
        <Titulo nota="(para qué se usó)">Por uso</Titulo>
        <Tabla>
          <Cabecera primera="Uso" />
          <tbody>{d.usos.map((u) => <tr key={u.uso} className="border-t border-gray-100 dark:border-white/5"><td className="p-3 font-mono text-xs">{u.uso}</td><Cifras c={u} /></tr>)}</tbody>
        </Tabla>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Titulo>Por modelo</Titulo>
          <Tabla>
            <Cabecera primera="Modelo" />
            <tbody>{d.modelos.map((u) => <tr key={u.modelo} className="border-t border-gray-100 dark:border-white/5"><td className="p-3 font-mono text-xs">{u.modelo}</td><Cifras c={u} /></tr>)}</tbody>
          </Tabla>
        </div>
        <div className="flex flex-col gap-2">
          <Titulo>Por clave de la API</Titulo>
          <Tabla>
            <Cabecera primera="Clave" />
            <tbody>{d.claves.map((u) => <tr key={u.clave ?? "-"} className="border-t border-gray-100 dark:border-white/5"><td className="p-3 font-mono text-xs">{claveTxt(u.clave)}</td><Cifras c={u} /></tr>)}</tbody>
          </Tabla>
        </div>
      </div>
      {d.transcripcion ? <Transcripcion t={d.transcripcion} /> : null}
    </div>
  );
}

function Contenido() {
  const c = useSearchParams().get("c");
  const { corredora } = useIa();
  const [dias, setDias] = useState("30");
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {c ? <Link href="/ia" className="text-sm text-indigo-700 hover:underline dark:text-indigo-300">← Todas las corredoras</Link> : null}
          <h1 className="text-2xl font-bold">Consumo de IA{c && corredora?.corredora.id === c ? ` · ${corredora.corredora.nombre}` : ""}</h1>
          <p className="text-sm text-gray-500">Tokens que gasta la IA de la plataforma, por corredora, usuario y clave de la API. Es solo un registro: no limita nada.</p>
        </div>
        <Select id="periodo" label="Período" value={dias} onChange={(e) => setDias(e.target.value)} opciones={PERIODOS} />
      </div>
      <p className="text-xs text-gray-500">Tokens = entrada + salida + caché de la IA de texto. La transcripción de audios va al final, en minutos y costo estimado.</p>
      {c ? <DeCorredora id={c} dias={dias} /> : <General dias={dias} />}
    </section>
  );
}

export default function ConsumoIa() {
  return <Suspense fallback={<Spinner />}><Contenido /></Suspense>;
}
