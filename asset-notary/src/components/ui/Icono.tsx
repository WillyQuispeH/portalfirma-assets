// Íconos de trazo (24×24), sin librerías.
const RUTAS: Record<string, string> = {
  documento: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4",
  descargar: "M12 4v11M7 10l5 5 5-5M5 20h14",
  subir: "M12 20V9M7 14l5-5 5 5M5 4h14",
  check: "M5 12.5l4.5 4.5L19 7.5",
  reloj: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  capas: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  usuario: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  correo: "M4 6h16v12H4zM4 7l8 6 8-6",
  escudo: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  alerta: "M12 4l9 16H3zM12 10v4M12 17.5v.01",
  x: "M6 6l12 12M18 6L6 18",
  abrir: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  chevL: "M15 6l-6 6 6 6",
  chevR: "M9 6l6 6-6 6",
  zoomIn: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4M11 8v6M8 11h6",
  zoomOut: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4M8 11h6",
  edificio: "M4 21V5l8-2v18M12 8h8v13M8 8v.01M8 12v.01M8 16v.01M16 12v.01M16 16v.01M2 21h20",
};

export default function Icono({ nombre, tam = 18, className }: { nombre: keyof typeof RUTAS | string; tam?: number; className?: string }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={RUTAS[nombre] ?? ""} />
    </svg>
  );
}
