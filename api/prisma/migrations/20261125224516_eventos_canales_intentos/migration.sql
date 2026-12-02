-- DropIndex
DROP INDEX "eventos_canales_procesado_en_recibido_en_idx";

-- AlterTable
ALTER TABLE "eventos_canales" ADD COLUMN     "intentos" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "eventos_canales_procesado_en_creado_en_idx" ON "eventos_canales"("procesado_en", "creado_en");

