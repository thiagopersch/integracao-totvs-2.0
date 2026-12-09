-- CreateTable
CREATE TABLE "totvs_table_links" (
    "master_table" TEXT NOT NULL,
    "child_table" TEXT NOT NULL,
    "master_field" TEXT NOT NULL,
    "child_field" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "totvs_table_links_pkey" PRIMARY KEY ("master_table","child_table","master_field","child_field")
);

-- CreateIndex
CREATE INDEX "totvs_table_links_child_table_idx" ON "totvs_table_links"("child_table");
