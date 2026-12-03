// HTML → PDF en el servidor, con Chromium (puppeteer-core: no descarga nada, usa el Chromium del servidor).
//  · PDF_CHROMIUM: ruta del ejecutable (en Docker alpine: /usr/bin/chromium, que se instala en el Dockerfile).
//  · Un solo navegador compartido que se abre al primer PDF; cada PDF usa su propia pestaña. Nada queda guardado en el servidor
//    (los archivos de Asset viven en R2; el /tmp del contenedor es solo memoria): el navegador se cierra tras 60 s sin uso
//    (Puppeteer borra su perfil temporal al cerrarlo), no descarga componentes ni modelos y no usa caché en disco.
import { Injectable, Logger, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { existsSync } from 'node:fs';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';

const RUTAS = [
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];

const INACTIVO_MS = 60_000;

@Injectable()
export class PdfService implements OnModuleDestroy {
  private readonly log = new Logger('Pdf');
  private nav: Promise<Browser> | null = null;
  private enUso = 0;
  private reloj: NodeJS.Timeout | null = null;

  private ruta() {
    const r = process.env.PDF_CHROMIUM || RUTAS.find((x) => existsSync(x));
    if (!r || !existsSync(r))
      throw new ServiceUnavailableException(
        'El servidor no tiene Chromium para generar el PDF (variable PDF_CHROMIUM).',
      );
    return r;
  }

  private navegador() {
    this.nav ??= puppeteer
      .launch({
        executablePath: this.ruta(),
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          // sin descargas ni cachés en disco: Chromium se bajaba componentes y modelos (~90 MB) y llenaba el /tmp
          '--disable-component-update',
          '--disable-background-networking',
          '--disable-sync',
          '--disable-extensions',
          '--disable-default-apps',
          '--no-first-run',
          '--mute-audio',
          '--disk-cache-size=1',
          '--media-cache-size=1',
          '--disable-features=OptimizationHints,OptimizationGuideModelDownloading,OnDeviceModelService,Translate,MediaRouter',
        ],
        // el contenedor es de solo lectura salvo /tmp: sin un HOME escribible Chromium no crea su perfil y no abre
        // («Failed to create headless user data directory container»)
        env:
          process.platform !== 'linux'
            ? undefined
            : { ...process.env, HOME: '/tmp', XDG_CONFIG_HOME: '/tmp', XDG_CACHE_HOME: '/tmp' },
      })
      .then((b) => {
        b.on('disconnected', () => (this.nav = null));
        return b;
      })
      .catch((e: Error) => {
        this.nav = null;
        this.log.error(`no abrió Chromium: ${e.message}`);
        throw new ServiceUnavailableException(`No pude abrir Chromium para el PDF: ${e.message}`);
      });
    return this.nav;
  }

  /** el PDF (A4) de un HTML ya lleno */
  async pdf(html: string): Promise<Buffer> {
    this.enUso++;
    if (this.reloj) clearTimeout(this.reloj);
    this.reloj = null;
    let p: Page | undefined;
    try {
      const b = await this.navegador();
      p = await b.newPage();
      await p.setJavaScriptEnabled(false); // el documento es solo texto y estilo
      await p.setContent(html, { waitUntil: 'load', timeout: 30_000 });
      const bytes = await p.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
      return Buffer.from(bytes);
    } catch (e) {
      this.log.error(`no pude generar el PDF: ${(e as Error).message}`);
      throw e;
    } finally {
      await p?.close().catch(() => null);
      if (--this.enUso <= 0) this.reloj = setTimeout(() => void this.cerrar(), INACTIVO_MS);
    }
  }

  /** cierra el navegador (con él se borra su perfil temporal); el próximo PDF abre uno limpio */
  private async cerrar() {
    if (this.enUso > 0) return;
    const b = this.nav;
    this.nav = null;
    this.reloj = null;
    await (await b?.catch(() => null))?.close().catch(() => null);
  }

  async onModuleDestroy() {
    if (this.reloj) clearTimeout(this.reloj);
    this.enUso = 0;
    await this.cerrar();
  }
}
