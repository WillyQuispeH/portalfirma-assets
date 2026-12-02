import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { archivoEnv, validarEnv } from './config/env';
import { PrismaModule } from './prisma/prisma.service';
import { CifradoService } from './comun/cifrado';
import { SaludController } from './salud/salud.controller';
import { MetaGraph } from './meta/graph';
import { MetaController } from './meta/meta.controller';
import { WebhookController, WebhookService } from './meta/webhook';
import { ConexionesService } from './conexiones/conexiones';
import { InternoController } from './conexiones/interno';
import { SalidaService } from './eventos/salida';
import { MensajesController, MensajesService } from './mensajes/mensajes';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, envFilePath: archivoEnv(), validate: validarEnv }), PrismaModule],
  controllers: [SaludController, MetaController, WebhookController, InternoController, MensajesController],
  providers: [CifradoService, MetaGraph, SalidaService, ConexionesService, WebhookService, MensajesService],
})
export class AppModule {}
