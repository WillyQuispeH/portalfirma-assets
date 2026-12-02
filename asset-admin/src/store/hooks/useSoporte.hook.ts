// Interfaz pública de soporte para los componentes (no importan el store directo).
import { useSoporteStore } from "@/store/zustand/soporte.store";

export function useSoporte() {
  const corredoras = useSoporteStore((s) => s.corredoras);
  const usuarios = useSoporteStore((s) => s.usuarios);
  const conversaciones = useSoporteStore((s) => s.conversaciones);
  const conversacion = useSoporteStore((s) => s.conversacion);
  const hilos = useSoporteStore((s) => s.hilos);
  const acciones = useSoporteStore((s) => s.acciones);
  const onLoading = useSoporteStore((s) => s.onLoading);
  const onError = useSoporteStore((s) => s.onError);
  const error = useSoporteStore((s) => s.error);
  const soporteCorredoras = useSoporteStore((s) => s.soporteCorredoras);
  const soporteUsuarios = useSoporteStore((s) => s.soporteUsuarios);
  const soporteCambiarClave = useSoporteStore((s) => s.soporteCambiarClave);
  const soporteConversaciones = useSoporteStore((s) => s.soporteConversaciones);
  const soporteConversacion = useSoporteStore((s) => s.soporteConversacion);
  const soporteHilos = useSoporteStore((s) => s.soporteHilos);
  const soporteAcciones = useSoporteStore((s) => s.soporteAcciones);
  return {
    corredoras, usuarios, conversaciones, conversacion, hilos, acciones, onLoading, onError, error,
    soporteCorredoras, soporteUsuarios, soporteCambiarClave, soporteConversaciones, soporteConversacion, soporteHilos, soporteAcciones,
  };
}
