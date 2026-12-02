// GET /v1/salud: el servicio está arriba y llega a su base (monitoreo y healthcheck de Docker).
import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Controller('salud')
export class SaludController {
  constructor(private readonly db: PrismaService) {}

  @Get()
  async salud() {
    try {
      await this.db.$queryRaw`SELECT 1`;
      return { ok: true, db: true };
    } catch {
      throw new ServiceUnavailableException({ ok: false, db: false });
    }
  }
}
