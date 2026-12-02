"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useIa } from "@/store/hooks/useIa.hook";
import type { IIaCifras } from "@/store/interfaces/soporte.interface";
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
      <p className="text-xs text-gray-500">Tokens = entrada + salida + caché. Los audios de WhatsApp (transcripción de OpenAI) no se registran aquí.</p>
      {c ? <DeCorredora id={c} dias={dias} /> : <General dias={dias} />}
    </section>
  );
}

export default function ConsumoIa() {
  return <Suspense fallback={<Spinner />}><Contenido /></Suspense>;
}
