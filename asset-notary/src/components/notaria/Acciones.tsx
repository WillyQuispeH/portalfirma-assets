// Tarjeta lavanda con lo que puede hacer la notaría: subir su versión o aprobar sin cambios.
"use client";
import { useState } from "react";
import { Aviso, Boton, Campo, Tarjeta, ZonaArchivo } from "@/components/ui";
import { aBase64, llamar, type Revision } from "@/lib/api";

const AUTOR = "asset-notary:autor";
const MAX = 20 * 1024 * 1024;
const autorGuardado = () => (typeof window === "undefined" ? "" : (localStorage.getItem(AUTOR) ?? ""));

type Modo = null | "subir" | "aprobar";

export default function Acciones({ token, rev, listo }: { token: string; rev: Revision; listo: (r: Revision, texto: string) => void }) {
  const [modo, setModo] = useState<Modo>(null);
  const hecho = (r: Revision, texto: string) => {
    setModo(null);
    listo(r, texto);
  };
  const ult = rev.versiones.at(-1);
  const yaAprobada = rev.aprobadaNotaria === ult?.n;

  if (rev.estado !== "abierta")
    return (
      <Tarjeta tono="lavanda">
        <span className="text-xs font-semibold uppercase tracking-wide text-lav-softink">Revisión cerrada</span>
        <p className="m-0 mt-1 text-[15px] font-bold">La versión {rev.versionFinal} es la final</p>
        <p className="m-0 mt-1 text-sm text-lav-softink">Es la que se firma. Ya no se pueden subir versiones.</p>
      </Tarjeta>
    );

  if (modo)
    return (
      <Tarjeta titulo={modo === "subir" ? "Subir tu versión" : `Aprobar la versión ${ult?.n} sin cambios`}>
        {modo === "subir" ? (
          <Subir token={token} cancelar={() => setModo(null)} listo={(r) => hecho(r, "Tu versión quedó subida. El corredor ya fue avisado.")} />
        ) : (
          <Aprobar token={token} cancelar={() => setModo(null)} listo={(r) => hecho(r, "Aprobaste el documento. El corredor ya fue avisado.")} />
        )}
      </Tarjeta>
    );

  return (
    <Tarjeta tono="lavanda">
      <span className="text-xs font-semibold uppercase tracking-wide text-lav-softink">Tu revisión</span>
      <p className="m-0 mt-1 text-[15px] font-bold leading-snug">
        {yaAprobada ? `Ya aprobaste la versión ${ult?.n}` : "Revisa el documento y responde al corredor"}
      </p>
      <p className="m-0 mt-1 text-sm text-lav-softink">Descarga el Word, haz tus cambios y súbelo. Si está bien, apruébalo sin cambios.</p>
      <div className="mt-4 flex justify-end gap-2">
        <Boton variante="secundario" icono="check" disabled={yaAprobada} onClick={() => setModo("aprobar")}>Aprobar</Boton>
        <Boton icono="subir" onClick={() => setModo("subir")}>Subir mi versión</Boton>
      </div>
    </Tarjeta>
  );
}

function Subir({ token, cancelar, listo }: { token: string; cancelar: () => void; listo: (r: Revision) => void }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [autor, setAutor] = useState(autorGuardado);
  const [comentario, setComentario] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mal, setMal] = useState<string | null>(null);

  const elegir = (f: File | null) => {
    setMal(null);
    if (!f) return setArchivo(null);
    if (!/\.(docx|pdf)$/i.test(f.name)) {
      setMal(/\.doc$/i.test(f.name) ? "Es un Word antiguo (.doc): guárdalo como .docx y vuelve a elegirlo." : "Elige un Word (.docx) o un PDF.");
      return setArchivo(null);
    }
    if (f.size > MAX) {
      setMal("El archivo supera los 20 MB.");
      return setArchivo(null);
    }
    setArchivo(f);
  };

  const enviar = async () => {
    if (!archivo) return setMal("Elige el archivo.");
    setOcupado(true);
    setMal(null);
    try {
      if (autor.trim()) localStorage.setItem(AUTOR, autor.trim());
      listo(
        await llamar<Revision>(`/${token}/version`, {
          archivo: await aBase64(archivo),
          nombre: archivo.name,
          comentario: comentario.trim() || undefined,
          autor: autor.trim() || undefined,
        }),
      );
    } catch (e) {
      setMal((e as Error).message);
      setOcupado(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <ZonaArchivo archivo={archivo} elegir={elegir} disabled={ocupado} ayuda="Word (.docx) o PDF · hasta 20 MB"
        accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" />
      <Campo etiqueta="Tu nombre" valor={autor} cambiar={setAutor} max={120} disabled={ocupado} placeholder="Quién revisó" />
      <Campo etiqueta="Comentario para el corredor (opcional)" valor={comentario} cambiar={setComentario} max={2000} largo disabled={ocupado} placeholder="Qué cambiaste" />
      {ocupado && <Aviso>Subiendo y preparando el documento… puede tardar unos segundos.</Aviso>}
      {mal && <Aviso tono="error">{mal}</Aviso>}
      <div className="flex justify-end gap-2">
        <Boton variante="secundario" onClick={cancelar} disabled={ocupado}>Cancelar</Boton>
        <Boton icono="subir" onClick={enviar} cargando={ocupado} disabled={!archivo}>Subir</Boton>
      </div>
    </div>
  );
}

function Aprobar({ token, cancelar, listo }: { token: string; cancelar: () => void; listo: (r: Revision) => void }) {
  const [autor, setAutor] = useState(autorGuardado);
  const [comentario, setComentario] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mal, setMal] = useState<string | null>(null);
  const enviar = async () => {
    setOcupado(true);
    setMal(null);
    try {
      if (autor.trim()) localStorage.setItem(AUTOR, autor.trim());
      listo(await llamar<Revision>(`/${token}/aprobar`, { comentario: comentario.trim() || undefined, autor: autor.trim() || undefined }));
    } catch (e) {
      setMal((e as Error).message);
      setOcupado(false);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <Campo etiqueta="Tu nombre" valor={autor} cambiar={setAutor} max={120} disabled={ocupado} placeholder="Quién revisó" />
      <Campo etiqueta="Comentario (opcional)" valor={comentario} cambiar={setComentario} max={2000} largo disabled={ocupado} />
      {mal && <Aviso tono="error">{mal}</Aviso>}
      <div className="flex justify-end gap-2">
        <Boton variante="secundario" onClick={cancelar} disabled={ocupado}>Cancelar</Boton>
        <Boton icono="check" onClick={enviar} cargando={ocupado}>Aprobar</Boton>
      </div>
    </div>
  );
}
