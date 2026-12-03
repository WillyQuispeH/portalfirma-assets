// Rutas internas: solo las llama la API de Asset, con la cabecera Authorization: Bearer <CLAVE_INTERNA>.
// La API ya validó la sesión del usuario y dice de qué corredora es el pedido (corredoraId): aquí nunca se mezcla.
//  · GET    /v1/interno/estado                   qué se puede conectar en este servidor;
//  · POST   /v1/interno/conexiones/iniciar       { corredoraId, usuarioId?, tipo } → { url } que la app abre en el navegador;
//  · GET    /v1/interno/conexiones?corredoraId=  conexiones y cuentas de la corredora (sin tokens);
//  · PUT    /v1/interno/whatsapp/principal { corredoraId, numeroId }  el número de WhatsApp que se usa por defecto;
//  · DELETE /v1/interno/conexiones/:id?corredoraId=  desconectar;
//  · POST   /v1/interno/leads/traer { corredoraId }  lee de Meta los leads de los formularios de sus páginas.
import {
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  Injectable,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { timingSafeEqual } from 'crypto';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import type { Env } from '../config/env';
import { ConexionesService } from './conexiones';
import { WebhookService } from '../meta/webhook';

@Injectable()
export class ClaveInternaGuard implements CanActivate {
  private readonly clave: Buffer;

  constructor(config: ConfigService<Env, true>) {
    this.clave = Buffer.from(`Bearer ${config.get('CLAVE_INTERNA', { infer: true })}`);
  }

  canActivate(ctx: ExecutionContext) {
    const dada = Buffer.from(ctx.switchToHttp().getRequest<Request>().header('authorization') ?? '');
    if (dada.length !== this.clave.length || !timingSafeEqual(dada, this.clave)) throw new UnauthorizedException();
    return true;
  }
}

class IniciarDto {
  @IsUUID() corredoraId!: string;
  @IsOptional() @IsUUID() usuarioId?: string;
  @IsIn(['FACEBOOK', 'WHATSAPP']) tipo!: 'FACEBOOK' | 'WHATSAPP';
}

class CorredoraDto {
  @IsUUID() corredoraId!: string;
}

class PrincipalDto {
  @IsUUID() corredoraId!: string;
  @IsString() @MaxLength(40) numeroId!: string;
}

@UseGuards(ClaveInternaGuard)
@Controller('interno')
export class InternoController {
  constructor(
    private readonly conexiones: ConexionesService,
    private readonly webhook: WebhookService,
  ) {}

  @Get('estado')
  estado() {
    return this.conexiones.estado();
  }

  @Post('conexiones/iniciar')
  iniciar(@Body() b: IniciarDto) {
    return this.conexiones.iniciar(b);
  }

  @Get('conexiones')
  listar(@Query('corredoraId', ParseUUIDPipe) corredoraId: string) {
    return this.conexiones.listar(corredoraId);
  }

  @Put('whatsapp/principal')
  principal(@Body() b: PrincipalDto) {
    return this.conexiones.elegirNumeroPrincipal(b.corredoraId, b.numeroId);
  }

  @Delete('conexiones/:id')
  desconectar(@Param('id', ParseUUIDPipe) id: string, @Query('corredoraId', ParseUUIDPipe) corredoraId: string) {
    return this.conexiones.desconectar(corredoraId, id);
  }

  @Post('leads/traer')
  traerLeads(@Body() b: CorredoraDto) {
    return this.webhook.traerLeads(b.corredoraId);
  }
}
