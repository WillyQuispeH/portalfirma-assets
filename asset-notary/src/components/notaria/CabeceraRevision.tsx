// Cabecera de la revisión (pegada bajo la barra superior, como en el escritorio): documento, título, quién lo envía y estado.
import { CabeceraPagina, Etiqueta, type Tono } from "@/components/ui";
import { DOCUMENTOS, dia, type Revision } from "@/lib/api";

export function estadoDe(rev: Revision): { tono: Tono; texto: string } {
  if (rev.estado === "final") return { tono: "verde", texto: `Versión ${rev.versionFinal} final` };
  if (rev.aprobadaNotaria) return { tono: "verde", texto: `Aprobaste la versión ${rev.aprobadaNotaria}` };
  if (rev.versiones.at(-1)?.autor === "notaria") return { tono: "azul", texto: "Esperando al corredor" };
  return { tono: "amarillo", texto: "Pendiente de tu revisión" };
}

/** la cabecera pegada (bajo la barra superior, a todo el ancho) */
export function CabeceraRevision({ rev }: { rev: Revision }) {
  const e = estadoDe(rev);
  return (
    <CabeceraPagina
      migas={[rev.corredora, "Revisión notarial"]}
      sobretitulo={`${DOCUMENTOS[rev.documento] ?? "Documento"} · ${rev.notaria}`}
      titulo={rev.titulo}
      subtitulo={<>Enviado por <b className="font-semibold text-text">{rev.corredor.nombre || "el corredor"}</b>{rev.corredor.email ? ` · ${rev.corredor.email}` : ""}{rev.estado === "abierta" ? ` · link vigente hasta el ${dia(rev.expiraEn)}` : ""}</>}
      derecha={<Etiqueta tono={e.tono} punto>{e.texto}</Etiqueta>}
    />
  );
}
