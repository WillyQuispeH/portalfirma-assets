// Revisión notarial (api/src/documentos/revision-notarial.ts): lo que devuelve la API al corredor.
export type TDocumentoNotarial = 'mandato_venta' | 'mandato_arriendo' | 'carta_oferta' | 'promesa' | 'contrato_arriendo' | 'escritura' | 'acta_entrega' | 'otro';

export interface IVersionNotarial {
  n: number;
  autor: 'corredor' | 'notaria';
  autorNombre: string;
  comentario: string | null;
  nombre: string;
  tieneWord: boolean;
  sha256: string;
  creadoEn: string;
}

export interface IRevisionNotarial {
  id: string;
  negocioId: string | null;
  propiedadId: string | null;
  documento: TDocumentoNotarial;
  titulo: string;
  estado: 'abierta' | 'final' | 'anulada';
  vencido: boolean;
  link: string | null;
  notaria: { nombre: string; correo: string | null; telefono: string | null };
  expiraEn: string;
  versionFinal: number | null;
  aprobadaNotaria: number | null;
  vistoNotariaEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
  versiones: IVersionNotarial[];
}

export interface INuevaRevision {
  negocioId: string;
  documento: TDocumentoNotarial;
  titulo: string;
  notaria: { nombre: string; correo?: string; telefono?: string };
  bytes: Uint8Array;
  nombre: string;
  comentario?: string;
}
