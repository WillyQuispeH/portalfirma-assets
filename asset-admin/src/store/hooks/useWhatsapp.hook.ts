// Interfaz pública del WhatsApp de soporte para los componentes (no importan el store directo).
import { useWhatsappStore } from "@/store/zustand/whatsapp.store";

export function useWhatsapp() {
  const resumen = useWhatsappStore((s) => s.resumen);
  const clientes = useWhatsappStore((s) => s.clientes);
  const cliente = useWhatsappStore((s) => s.cliente);
  const fallos = useWhatsappStore((s) => s.fallos);
  const reintentando = useWhatsappStore((s) => s.reintentando);
  const aviso = useWhatsappStore((s) => s.aviso);
  const onLoading = useWhatsappStore((s) => s.onLoading);
  const onSaving = useWhatsappStore((s) => s.onSaving);
  const error = useWhatsappStore((s) => s.error);
  const waResumen = useWhatsappStore((s) => s.waResumen);
  const waClientes = useWhatsappStore((s) => s.waClientes);
  const waCliente = useWhatsappStore((s) => s.waCliente);
  const waFallos = useWhatsappStore((s) => s.waFallos);
  const waFalloReintentar = useWhatsappStore((s) => s.waFalloReintentar);
  const waFalloDescartar = useWhatsappStore((s) => s.waFalloDescartar);
  const waPausa = useWhatsappStore((s) => s.waPausa);
  return { resumen, clientes, cliente, fallos, reintentando, aviso, waFallos, waFalloReintentar, waFalloDescartar, onLoading, onSaving, error, waResumen, waClientes, waCliente, waPausa };
}
