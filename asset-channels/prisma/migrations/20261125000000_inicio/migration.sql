-- CreateEnum
CREATE TYPE "TipoConexion" AS ENUM ('FACEBOOK', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "EstadoConexion" AS ENUM ('ACTIVA', 'VENCIDA', 'DESCONECTADA');

-- CreateEnum
CREATE TYPE "TipoActivo" AS ENUM ('PAGINA', 'INSTAGRAM', 'WABA', 'NUMERO');

-- CreateTable
CREATE TABLE "conexiones" (
    "id" UUID NOT NULL,
    "corredora_id" UUID NOT NULL,
    "usuario_id" UUID,
    "tipo" "TipoConexion" NOT NULL,
    "estado" "EstadoConexion" NOT NULL DEFAULT 'ACTIVA',
    "meta_usuario_id" TEXT,
    "meta_nombre" TEXT,
    "negocio_id" TEXT,
    "token_cif" TEXT NOT NULL,
    "expira_en" TIMESTAMP(3),
    "alcances" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ultimo_error" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conexiones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activos" (
    "id" UUID NOT NULL,
    "conexion_id" UUID NOT NULL,
    "corredora_id" UUID NOT NULL,
    "tipo" "TipoActivo" NOT NULL,
    "externo_id" TEXT NOT NULL,
    "nombre" TEXT,
    "token_cif" TEXT,
    "datos" JSONB NOT NULL DEFAULT '{}',
    "suscrito" BOOLEAN NOT NULL DEFAULT false,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "activos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pendientes" (
    "state" TEXT NOT NULL,
    "corredora_id" UUID NOT NULL,
    "usuario_id" UUID,
    "tipo" "TipoConexion" NOT NULL,
    "expira_en" TIMESTAMP(3) NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pendientes_pkey" PRIMARY KEY ("state")
);

-- CreateTable
CREATE TABLE "eventos_entrantes" (
    "id" UUID NOT NULL,
    "objeto" TEXT NOT NULL,
    "cuerpo" JSONB NOT NULL,
    "recibido_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "procesado_en" TIMESTAMP(3),
    "error" TEXT,

    CONSTRAINT "eventos_entrantes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eventos_salientes" (
    "id" UUID NOT NULL,
    "corredora_id" UUID NOT NULL,
    "tipo" TEXT NOT NULL,
    "datos" JSONB NOT NULL,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "siguiente_intento" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enviado_en" TIMESTAMP(3),
    "ultimo_error" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eventos_salientes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "borrados_datos" (
    "codigo" TEXT NOT NULL,
    "meta_usuario_id" TEXT NOT NULL,
    "conexiones" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "borrados_datos_pkey" PRIMARY KEY ("codigo")
);

-- CreateIndex
CREATE INDEX "conexiones_corredora_id_tipo_idx" ON "conexiones"("corredora_id", "tipo");

-- CreateIndex
CREATE INDEX "conexiones_meta_usuario_id_idx" ON "conexiones"("meta_usuario_id");

-- CreateIndex
CREATE INDEX "activos_corredora_id_tipo_idx" ON "activos"("corredora_id", "tipo");

-- CreateIndex
CREATE UNIQUE INDEX "activos_tipo_externo_id_key" ON "activos"("tipo", "externo_id");

-- CreateIndex
CREATE INDEX "eventos_entrantes_procesado_en_recibido_en_idx" ON "eventos_entrantes"("procesado_en", "recibido_en");

-- CreateIndex
CREATE INDEX "eventos_salientes_enviado_en_siguiente_intento_idx" ON "eventos_salientes"("enviado_en", "siguiente_intento");

-- AddForeignKey
ALTER TABLE "activos" ADD CONSTRAINT "activos_conexion_id_fkey" FOREIGN KEY ("conexion_id") REFERENCES "conexiones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

