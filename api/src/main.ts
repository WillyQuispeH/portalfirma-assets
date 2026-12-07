import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, raw, urlencoded, type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import type { Env } from './config/env';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  app.use(helmet());
  // los documentos que se suben a Portalfirma van en base64 dentro del JSON (hasta 20 MB → ~27 MB); el resto, 100 kB
  app.use('/v1/portalfirma/herramientas', json({ limit: '30mb' }));
  // un PDF armado en la app, en base64, para enviarlo a firmar con la API de Portalfirma (hasta ~28 MB de PDF)
  app.use('/v1/firmas-envio', json({ limit: '42mb' }));
  // el comprobante de un pago (base64) en las acciones de un negocio
  app.use(/^\/v1\/negocios\/[\w-]+\/acciones\/(pago|postarriendo)\/?$/, json({ limit: '30mb' }));
  app.use('/v1/documentos', json({ limit: '30mb' })); // el comprobante de pago (PDF o foto) llega en base64
  app.use(['/v1/revisiones-notariales', '/v1/notary'], json({ limit: '30mb' })); // revisión notarial: Word o PDF en base64
  // una conversación del Agente completa (hasta 3 MB) y el lote que se sube al iniciar sesión
  app.use('/v1/agente/conversaciones', json({ limit: '8mb' }));
  // las reglas de la plataforma (hasta 2 MB) y los casos corregidos (lotes de hasta 50)
  app.use('/v1/reglas-notariales', json({ limit: '4mb' }));
  // la IA de la app manda páginas de documentos como imágenes y el dictado manda audio
  app.use('/v1/ia', json({ limit: '30mb' }));
  // el acta de visita recibe audios (hasta 25 MB) y fotos en base64
  app.use('/v1/actas-visita', json({ limit: '36mb' }));
  // datos de la corredora (incluye el logo como imagen en base64, hasta ~550 KB) y plantillas (texto de todas las cláusulas)
  app.use('/v1/corredora/datos', json({ limit: '1mb' }));
  app.use('/v1/plantillas', json({ limit: '2mb' }));
  // «enviar» de cada documento puede traer el PDF propio del corredor (hasta 20 MB) en vez del que arma Asset
  app.use(
    /^\/v1\/(cartas-oferta|mandatos-arriendo|mandatos-venta|promesas-compraventa|escrituras-compraventa|actas-entrega|ordenes-visita)\/enviar\/?$/,
    json({ limit: '30mb' }),
  );
  // KONVER firma el cuerpo tal cual llega: el webhook lo recibe crudo (Buffer) para verificar la firma
  app.use('/v1/konver/webhook', raw({ type: '*/*', limit: '200kb' }));
  // asset-channels firma cada evento (mensajes, leads): se recibe crudo para verificar la firma
  app.use('/v1/canales/eventos', raw({ type: '*/*', limit: '1mb' }));
  // API del sitio web de cada corredora (/v1/publico): la llaman webs de otros dominios. El guardia de la llave decide quién
  // entra (dominios autorizados); aquí solo se responde la consulta previa del navegador y se deja leer la respuesta.
  app.use('/v1/publico', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Vary', 'Origin');
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Expose-Headers', 'ETag');
    }
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
      res.setHeader('Access-Control-Allow-Headers', 'X-Api-Key, Content-Type, If-None-Match');
      res.setHeader('Access-Control-Max-Age', '600');
      res.status(204).end();
      return;
    }
    next();
  });
  app.use(json({ limit: '100kb' }));
  app.use(urlencoded({ extended: true, limit: '100kb' }));
  app.setGlobalPrefix('v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  // detrás de nginx en el servidor: la IP real del cliente viene en X-Forwarded-For
  app.set('trust proxy', 1);
  app.enableShutdownHooks();
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  // en producción solo la ve nginx (mismo servidor); en desarrollo, todas las interfaces
  await app.listen(
    config.get('PORT', { infer: true }),
    config.get('NODE_ENV', { infer: true }) === 'production' ? '127.0.0.1' : '0.0.0.0',
  );
}
void bootstrap();
