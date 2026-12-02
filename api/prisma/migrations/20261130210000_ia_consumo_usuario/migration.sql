-- Consumo de IA por usuario y por clave (asset-admin › Consumo de IA): quién consumió, con qué clave (solo sus últimos
-- caracteres) y los tokens de caché. Todo opcional: lo anterior queda como estaba.
ALTER TABLE "ia_consumo"
  ADD COLUMN "usuario_id" UUID,
  ADD COLUMN "clave" TEXT,
  ADD COLUMN "cache_lectura" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "cache_escritura" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "ia_consumo_usuario_id_creado_en_idx" ON "ia_consumo"("usuario_id", "creado_en");
CREATE INDEX "ia_consumo_creado_en_idx" ON "ia_consumo"("creado_en");
