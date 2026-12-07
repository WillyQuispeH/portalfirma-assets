// Llamadas al proceso principal para la revisión notarial (src/revision-notarial.js). Sin manejo de errores.
import { api } from '../../utils/api';
import type { INuevaRevision, IRevisionNotarial } from '../interfaces/revision-notarial.interface';

export const revisionNotarialService = {
  listar: (negocioId: string) => api<{ revisiones: IRevisionNotarial[] }>('rnListar', negocioId),
  ver: (id: string) => api<IRevisionNotarial>('rnVer', id),
  crear: (o: INuevaRevision) => api<{ revision: IRevisionNotarial; link: string }>('rnCrear', o),
  version: (revId: string, bytes: Uint8Array, nombre: string, comentario?: string) => api<IRevisionNotarial>('rnVersion', { revId, bytes, nombre, comentario }),
  final: (revId: string, n?: number) => api<IRevisionNotarial>('rnFinal', { revId, n }),
  reabrir: (id: string) => api<IRevisionNotarial>('rnReabrir', id),
  anular: (id: string) => api<IRevisionNotarial>('rnAnular', id),
  nuevoLink: (id: string) => api<{ revision: IRevisionNotarial; link: string }>('rnNuevoLink', id),
  abrir: (revId: string, n: number, tipo: 'pdf' | 'docx') => api<{ ok: boolean }>('rnAbrir', { revId, n, tipo }),
  // el PDF final en un temporal ({ name, path, size }), para «Enviar a firmar»
  pdfFinal: (id: string) => api<{ name: string; path: string; size: number }>('rnPdfFinal', id),
};
