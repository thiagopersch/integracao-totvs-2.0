-- CreateEnum
CREATE TYPE "DataSourceOrigin" AS ENUM ('LINK', 'MANUAL');

-- AlterTable
ALTER TABLE "data_sources" ADD COLUMN "origin" "DataSourceOrigin" NOT NULL DEFAULT 'LINK';
