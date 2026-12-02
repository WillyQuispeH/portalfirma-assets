const ZONA = "America/Santiago";

/** «23 nov 2026, 15:20» en hora de Chile */
export function fechaHora(iso?: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-CL", { timeZone: ZONA, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** «hace 3 h», «hace 2 días» */
export function hace(iso?: string | null): string {
  if (!iso) return "nunca";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return "hace un momento";
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  const d = Math.round(s / 86400);
  return d === 1 ? "hace 1 día" : `hace ${d} días`;
}

export const telefonoTxt = (t?: string | null) => {
  const d = String(t ?? "").replace(/\D/g, "");
  return d.length >= 11 ? `+${d.slice(0, 2)} ${d.slice(2, 3)} ${d.slice(3, 7)} ${d.slice(7)}` : t || "—";
};
