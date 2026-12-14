-- AlterEnum
ALTER TYPE "DataSourceOrigin" ADD VALUE 'DOCUMENT';

-- CreateTable
CREATE TABLE "data_source_documents" (
    "id" TEXT NOT NULL,
    "data_source_id" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "data_source_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_source_images" (
    "id" TEXT NOT NULL,
    "data_source_id" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "data_source_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "data_source_documents_data_source_id_key" ON "data_source_documents"("data_source_id");

-- CreateIndex
CREATE UNIQUE INDEX "data_source_images_data_source_id_hash_key" ON "data_source_images"("data_source_id", "hash");

-- AddForeignKey
ALTER TABLE "data_source_documents" ADD CONSTRAINT "data_source_documents_data_source_id_fkey" FOREIGN KEY ("data_source_id") REFERENCES "data_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_source_images" ADD CONSTRAINT "data_source_images_data_source_id_fkey" FOREIGN KEY ("data_source_id") REFERENCES "data_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
