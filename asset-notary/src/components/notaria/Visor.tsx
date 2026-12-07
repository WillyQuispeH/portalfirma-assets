"use client";
// El documento de la versión elegida (visor pdf.js del kit, la hoja entera) y sus descargas.
import { useState } from "react";
import { Boton, Etiqueta, Tarjeta, VisorPdf } from "@/components/ui";
import { BASE, fecha, llamar, type Version } from "@/lib/api";

export default function Visor({ token, v, final, aprobada }: { token: string; v: Version; final: boolean; aprobada: boolean }) {
  const src = `${BASE}/${token}/versiones/${v.n}/ver`;
  return (
    <Tarjeta
      className="flex h-full min-h-0 flex-col"
      cuerpoClassName="min-h-0 flex-1"
      titulo={
        <span className="flex flex-wrap items-center gap-2">
          Versión {v.n}
          {final && <Etiqueta tono="verde">Final</Etiqueta>}
          {aprobada && <Etiqueta tono="verde">Aprobada</Etiqueta>}
        </span>
      }
      subtitulo={`${v.autor === "notaria" ? "Notaría" : "Corredor"}: ${v.autorNombre || "—"} · ${fecha(v.creadoEn)}`}
      accion={
        <span className="flex gap-2">
          <Descargar token={token} v={v} tipo="pdf" />
          {v.tieneWord && <Descargar token={token} v={v} tipo="docx" />}
        </span>
      }
    >
      <VisorPdf key={v.n} url={src} />
    </Tarjeta>
  );
}

function Descargar({ token, v, tipo }: { token: string; v: Version; tipo: "pdf" | "docx" }) {
  const [ocupado, setOcupado] = useState(false);
  const bajar = async () => {
    setOcupado(true);
    try {
      window.location.href = (await llamar<{ url: string }>(`/${token}/versiones/${v.n}/${tipo}`)).url;
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <Boton tamano="sm" variante={tipo === "docx" ? "principal" : "secundario"} icono="descargar" cargando={ocupado} onClick={bajar}>
      {tipo === "pdf" ? "PDF" : "Word"}
    </Boton>
  );
}
