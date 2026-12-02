// Interfaz pública del consumo de IA para los componentes (no importan el store directo).
import { useIaStore } from "@/store/zustand/ia.store";

export function useIa() {
  const general = useIaStore((s) => s.general);
  const corredora = useIaStore((s) => s.corredora);
  const onLoading = useIaStore((s) => s.onLoading);
  const error = useIaStore((s) => s.error);
  const iaGeneral = useIaStore((s) => s.iaGeneral);
  const iaCorredora = useIaStore((s) => s.iaCorredora);
  return { general, corredora, onLoading, error, iaGeneral, iaCorredora };
}
