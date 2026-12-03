-- Propiedades creadas en Asset: el correlativo PF parte en 7000 (pedido 2026-12-02). Las existentes no cambian.
ALTER TABLE "corredoras" ALTER COLUMN "siguiente_codigo" SET DEFAULT 7000;
UPDATE "corredoras" SET "siguiente_codigo" = 7000 WHERE "siguiente_codigo" < 7000;
