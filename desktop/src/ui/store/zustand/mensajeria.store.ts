// Quién maneja los mensajes de la corredora: wechatia (lo de siempre) o Meta propio (asset-channels). Lo define soporte desde
// asset-admin; aquí solo se lee (una vez por sesión y cada vez que se abre Integraciones) para que cada pantalla muestre los
// botones que corresponden. Si no se puede saber (sin sesión, servidor viejo), se queda en wechatia.
import { create } from 'zustand';
import { integracionesService as s } from '../services/integraciones.service';

export type TProveedorMensajeria = 'WECHATIA' | 'CANALES';

interface IMensajeriaState {
  proveedor: TProveedorMensajeria;
  cargado: boolean;
  mensajeriaCargar: () => Promise<void>;
}

export const useMensajeriaStore = create<IMensajeriaState>((set) => ({
  proveedor: 'WECHATIA',
  cargado: false,
  mensajeriaCargar: async () => {
    try {
      const r = await s.meta();
      set({ proveedor: r.ok && r.data?.proveedor === 'CANALES' ? 'CANALES' : 'WECHATIA', cargado: true });
    } catch {
      set({ cargado: true });
    }
  },
}));
