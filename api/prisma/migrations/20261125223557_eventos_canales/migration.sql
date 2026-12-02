-- CreateTable
CREATE TABLE "eventos_canales" (
    "id" UUID NOT NULL,
    "corredora_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "datos" JSONB NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL,
    "recibido_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "procesado_en" TIMESTAMP(3),
    "error" TEXT,

    CONSTRAINT "eventos_canales_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "eventos_canales_corredora_id_recibido_en_idx" ON "eventos_canales"("corredora_id", "recibido_en");

-- CreateIndex
CREATE INDEX "eventos_canales_procesado_en_recibido_en_idx" ON "eventos_canales"("procesado_en", "recibido_en");

