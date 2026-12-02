import type { TRolPersona } from "@/store/interfaces/admin.interface";

export const ROLES: [TRolPersona, string][] = [
  ["propietario", "Propietario"],
  ["arrendatario", "Arrendatario"],
  ["comprador", "Comprador"],
  ["codeudor", "Codeudor"],
  ["interesado", "Interesado"],
  ["proveedor", "Proveedor"],
];
export const ROL: Record<string, string> = Object.fromEntries(ROLES);
