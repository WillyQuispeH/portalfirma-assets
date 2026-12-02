-- CreateEnum
CREATE TYPE "proveedor_mensajeria" AS ENUM ('WECHATIA', 'CANALES');

-- AlterTable: quién maneja los mensajes de cada corredora (wechatia por defecto, lo que hay hoy)
ALTER TABLE "corredoras" ADD COLUMN "mensajeria" "proveedor_mensajeria" NOT NULL DEFAULT 'WECHATIA';
