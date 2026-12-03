// «Subir mi PDF»: en cada ventana de un documento que arma Asset (orden de visita, carta oferta, mandatos, promesa, escritura, acta
// de entrega) el corredor puede enviar a firmar SU propio PDF en vez del generado. La vista previa muestra el suyo (y ahí se ubican
// las firmas) y «Enviar a firmar» lo manda en el campo `pdf` (base64); el servidor lo usa en lugar del que arma.
//   const propio = usePdfPropio(setError);
//   <PdfConFirmas pdf={propio.pdf || pdf} … />   ·   alEnviar(propio.pdf)   ·   <MenuMas opciones={[propio.opcion('maPropio'), …]} />
import { useState } from 'react';
import type { IOpcionMenu } from '../../ui/MenuMas';

const MAX = 20 * 1024 * 1024;

function leer(f: File): Promise<string> {
  return new Promise((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => mal(new Error('No pude leer el archivo.'));
    r.readAsDataURL(f);
  });
}

export function usePdfPropio(alError: (m: string) => void) {
  const [propio, setPropio] = useState<{ pdf: string; nombre: string } | null>(null);

  const elegir = () => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = '.pdf,application/pdf';
    i.onchange = async () => {
      const f = i.files?.[0];
      if (!f) return;
      if (f.size > MAX) return alError('El PDF supera los 20 MB.');
      try {
        const pdf = await leer(f);
        if (!atob(pdf.slice(0, 8)).startsWith('%PDF-')) return alError('El archivo no es un PDF.');
        setPropio({ pdf, nombre: f.name });
        alError('');
      } catch (e) { alError(e instanceof Error ? e.message : String(e)); }
    };
    i.click();
  };

  /** la opción del menú «⋯»: subir el propio o volver al de Asset */
  const opcion = (id: string, disabled?: boolean): IOpcionMenu => (propio
    ? { id: `${id}Quitar`, texto: 'Usar el PDF de Asset', icono: 'refresh', disabled, alTocar: () => setPropio(null) }
    : { id: `${id}Subir`, texto: 'Subir mi PDF', icono: 'upload', disabled, alTocar: elegir });

  return { pdf: propio?.pdf, nombre: propio?.nombre, elegir, quitar: () => setPropio(null), opcion };
}
