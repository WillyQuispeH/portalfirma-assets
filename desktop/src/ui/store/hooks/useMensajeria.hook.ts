// Interfaz pública: ¿los mensajes de la corredora van por Meta propio (asset-channels) o por wechatia?
import { useEffect } from 'react';
import { useMensajeriaStore } from '../zustand/mensajeria.store';

export function useMensajeria() {
  const proveedor = useMensajeriaStore((s) => s.proveedor);
  const cargado = useMensajeriaStore((s) => s.cargado);
  const cargar = useMensajeriaStore((s) => s.mensajeriaCargar);
  useEffect(() => { if (!cargado) void cargar(); }, [cargado, cargar]);
  return { proveedor, metaPropio: proveedor === 'CANALES' };
}
