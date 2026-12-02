import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, raw, urlencoded } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import type { Env } from './config/env';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  app.use(helmet());
  // Meta firma el cuerpo tal cual llega: el webhook lo recibe crudo (Buffer) para verificar la firma.
  // Un aviso de WhatsApp puede traer varios mensajes: hasta 3 MB.
  app.use('/v1/meta/webhook', raw({ type: '*/*', limit: '3mb' }));
  app.use(json({ limit: '100kb' }));
  // borrar-datos y desautorizar llegan como formulario (signed_request)
  app.use(urlencoded({ extended: false, limit: '20kb' }));
  app.setGlobalPrefix('v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  // detrás de nginx en el servidor
  app.set('trust proxy', 1);
  app.enableShutdownHooks();
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  await app.listen(
    config.get('PORT', { infer: true }),
    config.get('NODE_ENV', { infer: true }) === 'production' ? '127.0.0.1' : '0.0.0.0',
  );
}
void bootstrap();

