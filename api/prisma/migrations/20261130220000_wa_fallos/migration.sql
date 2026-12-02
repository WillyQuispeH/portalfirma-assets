-- Acciones del asistente de WhatsApp que fallaron por un error del servidor: soporte las reintenta desde asset-admin.
CREATE TABLE "wa_fallos" (
  "id" BIGSERIAL NOT NULL,
  "corredora_id" UUID NOT NULL,
  "usuario_id" UUID NOT NULL,
  "persona" TEXT NOT NULL,
  "herramienta" TEXT NOT NULL,
  "args" JSONB NOT NULL,
  "texto" TEXT NOT NULL,
  "adjuntos" JSONB NOT NULL DEFAULT '[]',
  "hilo" JSONB NOT NULL,
  "error" TEXT NOT NULL,
  "estado" TEXT NOT NULL DEFAULT 'pendiente',
  "intentos" INTEGER NOT NULL DEFAULT 1,
  "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actualizado_en" TIMESTAMP(3) NOT NULL,
  "reintentado_en" TIMESTAMP(3),
  "reintentado_por" TEXT,
  CONSTRAINT "wa_fallos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "wa_fallos_corredora_id_estado_creado_en_idx" ON "wa_fallos"("corredora_id", "estado", "creado_en");
CREATE INDEX "wa_fallos_usuario_id_herramienta_estado_idx" ON "wa_fallos"("usuario_id", "herramienta", "estado");
