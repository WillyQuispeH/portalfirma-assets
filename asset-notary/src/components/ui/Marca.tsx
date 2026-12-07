// Logo de Portalfirma + «Asset» con la casita, igual que la barra superior del escritorio (desktop/src/renderer/index.html).
/* eslint-disable @next/next/no-img-element -- logo fijo y chico */
export default function Marca() {
  return (
    <span className="flex flex-none items-center gap-2 font-bold">
      <img src="/logo.png" alt="Portalfirma" className="block h-[26px]" />
      <span className="ml-1.5 inline-flex items-center gap-[5px] text-[13px] font-bold tracking-[.02em] text-muted">
        Asset
        <svg className="block size-[19px] drop-shadow-[0_2px_3px_rgba(51,70,199,.28)]" viewBox="0 0 24 24" aria-hidden="true">
          <defs>
            <linearGradient id="casaG" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#5b7cfa" />
              <stop offset=".55" stopColor="#3346c7" />
              <stop offset="1" stopColor="#7c3aed" />
            </linearGradient>
          </defs>
          <path d="M3 11.2 12 4l9 7.2" fill="none" stroke="url(#casaG)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M5.6 10v8.6c0 .8.6 1.4 1.4 1.4h10c.8 0 1.4-.6 1.4-1.4V10L12 5.2Z" fill="url(#casaG)" />
          <rect x="10.2" y="14" width="3.6" height="6" rx=".8" fill="#fff" />
          <rect x="15.2" y="11.6" width="2.2" height="2.2" rx=".4" fill="#fff" opacity=".85" />
          <path d="M16.4 6.2V4.6h1.9v3.1" fill="url(#casaG)" />
        </svg>
      </span>
    </span>
  );
}
