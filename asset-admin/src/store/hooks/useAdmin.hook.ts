// Interfaz pública de personas, negocios y plantillas para los componentes (no importan el store directo).
import { useAdminStore } from "@/store/zustand/admin.store";

export function useAdmin() {
  return useAdminStore();
}
