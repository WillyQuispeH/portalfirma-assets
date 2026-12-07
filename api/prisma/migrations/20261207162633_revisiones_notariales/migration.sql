-- CreateTable
CREATE TABLE "revisiones_notariales" (
    "id" UUID NOT NULL,
    "corredora_id" UUID NOT NULL,
    "negocio_id" TEXT,
    "propiedad_id" UUID,
    "documento" TEXT NOT NULL DEFAULT 'otro',
    "titulo" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'abierta',
    "notaria_nombre" TEXT NOT NULL,
    "notaria_correo" TEXT,
    "notaria_telefono" TEXT,
    "token_hash" TEXT NOT NULL,
    "expira_en" TIMESTAMP(3) NOT NULL,
    "version_final" INTEGER,
    "aprobada_notaria" INTEGER,
    "visto_notaria_en" TIMESTAMP(3),
    "creado_por_id" UUID NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "revisiones_notariales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "revision_versiones" (
    "id" UUID NOT NULL,
    "revision_id" UUID NOT NULL,
    "n" INTEGER NOT NULL,
    "autor" TEXT NOT NULL,
    "autor_nombre" TEXT NOT NULL,
    "comentario" TEXT,
    "pdf_clave" TEXT NOT NULL,
    "docx_clave" TEXT,
    "pdf_sha256" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "revision_versiones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "revisiones_notariales_token_hash_key" ON "revisiones_notariales"("token_hash");

-- CreateIndex
CREATE INDEX "revisiones_notariales_corredora_id_negocio_id_idx" ON "revisiones_notariales"("corredora_id", "negocio_id");

-- CreateIndex
CREATE INDEX "revisiones_notariales_corredora_id_actualizado_en_idx" ON "revisiones_notariales"("corredora_id", "actualizado_en");

-- CreateIndex
CREATE UNIQUE INDEX "revision_versiones_revision_id_n_key" ON "revision_versiones"("revision_id", "n");

-- AddForeignKey
ALTER TABLE "revisiones_notariales" ADD CONSTRAINT "revisiones_notariales_corredora_id_fkey" FOREIGN KEY ("corredora_id") REFERENCES "corredoras"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revision_versiones" ADD CONSTRAINT "revision_versiones_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "revisiones_notariales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

