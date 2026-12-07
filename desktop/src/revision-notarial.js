// Revisión notarial (api/src/documentos/revision-notarial.ts): el corredor manda un documento del negocio a una notaría con un
// link (asset-notary); la notaría baja el Word, sube su versión o aprueba; la versión que el corredor marca como final es la que
// se envía a firmar. Todo lo guarda el servidor (versiones en Word y PDF, conversión con Adobe). Sin cuenta de Asset no está.
const fs = require('fs');
const path = require('path');
const asset = () => require('./asset');
const api = async (m, r, c, ms) => { try { return await asset().llamar(m, r, c, ms); } catch (e) { throw new Error(e.message); } };
const id = (x) => encodeURIComponent(String(x || ''));
const b64 = (bytes) => Buffer.from(bytes instanceof Uint8Array ? bytes : Buffer.from(bytes || [])).toString('base64');

module.exports = ({ tmpDir, abrirUrl }) => ({
  listar: (negocioId) => api('GET', `/revisiones-notariales?negocioId=${id(negocioId)}`),
  ver: (revId) => api('GET', `/revisiones-notariales/${id(revId)}`),
  // subir un documento convierte con Adobe lo que falte (Word ↔ PDF): puede tardar
  crear: ({ negocioId, documento, titulo, notaria, bytes, nombre, comentario }) =>
    api('POST', '/revisiones-notariales', { negocioId, documento, titulo, notaria, archivo: b64(bytes), nombre, ...(comentario ? { comentario } : {}) }, 180000),
  version: ({ revId, bytes, nombre, comentario }) =>
    api('POST', `/revisiones-notariales/${id(revId)}/version`, { archivo: b64(bytes), nombre, ...(comentario ? { comentario } : {}) }, 180000),
  final: ({ revId, n }) => api('POST', `/revisiones-notariales/${id(revId)}/final`, n ? { n } : {}),
  reabrir: (revId) => api('POST', `/revisiones-notariales/${id(revId)}/reabrir`, {}),
  anular: (revId) => api('POST', `/revisiones-notariales/${id(revId)}/anular`, {}),
  nuevoLink: (revId) => api('POST', `/revisiones-notariales/${id(revId)}/nuevo-link`, {}),
  /** abre (descarga) el PDF o el Word de una versión con el navegador */
  abrir: async ({ revId, n, tipo }) => {
    const r = await api('GET', `/revisiones-notariales/${id(revId)}/versiones/${Number(n) || 0}/${tipo === 'docx' ? 'docx' : 'pdf'}`);
    if (process.env.PF_MOCK !== '1') abrirUrl(r.url);
    return { ok: true };
  },
  /** el PDF final, guardado en un temporal, listo para la pantalla «Enviar a firmar» ({ name, path, size }) */
  pdfFinal: async (revId) => {
    const r = await api('GET', `/revisiones-notariales/${id(revId)}/final/pdf`, undefined, 120000);
    const bytes = Buffer.from(r.pdf, 'base64');
    const dir = path.join(tmpDir(), 'notaria'); fs.mkdirSync(dir, { recursive: true });
    const archivo = path.join(dir, String(r.nombre || 'Documento.pdf').replace(/[\/:*?"<>|]/g, '-'));
    fs.writeFileSync(archivo, bytes);
    return { name: path.basename(archivo), path: archivo, size: bytes.length };
  },
});
