// Cifrado de los tokens de Meta con AES-256-GCM (mismo formato que la API: «v1.<iv>.<etiqueta>.<cifrado>» en base64url).
// La llave es CLAVE_CIFRADO del .env, propia de este servicio, y nunca sale del servidor.
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import type { Env } from '../config/env';

export function cifrarCon(llave: Buffer, texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', llave, iv);
  const datos = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), datos.toString('base64url')].join('.');
}

export function descifrarCon(llave: Buffer, guardado: string): string {
  const [v, iv, tag, datos] = guardado.split('.');
  if (v !== 'v1' || !iv || !tag || datos === undefined) throw new Error('Secreto con formato desconocido');
  const d = createDecipheriv('aes-256-gcm', llave, Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(datos, 'base64url')), d.final()]).toString('utf8');
}

@Injectable()
export class CifradoService {
  private readonly llave: Buffer;

  constructor(config: ConfigService<Env, true>) {
    this.llave = Buffer.from(String(config.get('CLAVE_CIFRADO', { infer: true })), 'base64');
  }

  cifrar = (texto: string) => cifrarCon(this.llave, texto);
  descifrar = (guardado: string) => descifrarCon(this.llave, guardado);
}
