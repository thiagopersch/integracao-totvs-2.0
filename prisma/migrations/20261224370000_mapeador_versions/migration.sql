CREATE TABLE "mapeador_versoes" (
    "id" TEXT NOT NULL,
    "projeto_id" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mapeador_versoes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "mapeador_versoes_projeto_id_created_at_idx" ON "mapeador_versoes"("projeto_id", "created_at");
