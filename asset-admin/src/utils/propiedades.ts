// Textos de las propiedades (tipo, estados, precios).
const TIPOS: Record<string, string> = {
  casa: "Casa",
  departamento: "Departamento",
  oficina: "Oficina",
  sitio: "Sitio",
  local_comercial: "Local comercial",
  industrial: "Industrial",
  agricola: "Agrícola",
  parcela: "Parcela",
  estacionamiento: "Estacionamiento",
  terreno_construccion: "Terreno",
};
export const tipoProp = (t: string) => TIPOS[t] ?? t.replace(/_/g, " ");

const ESTADOS: Record<string, string> = { disponible: "Disponible", reservada: "Reservada", vendida: "Vendida", arrendada: "Arrendada", no_disponible: "No disponible" };
export const estadoProp = (e: string | null) => (e ? ESTADOS[e] ?? e : "—");
export const tonoProp = (e: string | null) => (e === "disponible" ? "verde" : e === "reservada" ? "amarillo" : e === "vendida" || e === "arrendada" ? "indigo" : "gris");

/** «UF 4.500» · «$ 650.000» */
export function precio(v: number | null, moneda: string | null): string {
  if (v == null) return "—";
  const n = v.toLocaleString("es-CL", { maximumFractionDigits: moneda === "CLP" ? 0 : 2 });
  return moneda === "CLP" ? `$ ${n}` : `${moneda ?? ""} ${n}`.trim();
}
