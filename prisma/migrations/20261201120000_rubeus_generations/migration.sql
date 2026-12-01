-- Histórico de gerações das ferramentas Rubeus, por cliente.
CREATE TYPE "RubeusTool" AS ENUM ('DOCS', 'SQL_DOCS', 'LOGIC_DOCS', 'COMPARE', 'FIELD_SEARCH', 'LOG_ANALYSIS', 'FORM_TESTS');

CREATE TABLE "rubeus_generations" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "user_id" TEXT,
    "tool" "RubeusTool" NOT NULL,
    "title" TEXT NOT NULL,
    "params" JSONB NOT NULL DEFAULT '{}',
    "result" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rubeus_generations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "rubeus_generations_client_id_tool_created_at_idx" ON "rubeus_generations"("client_id", "tool", "created_at");
CREATE INDEX "rubeus_generations_organization_id_idx" ON "rubeus_generations"("organization_id");

ALTER TABLE "rubeus_generations" ADD CONSTRAINT "rubeus_generations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rubeus_generations" ADD CONSTRAINT "rubeus_generations_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rubeus_generations" ADD CONSTRAINT "rubeus_generations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
