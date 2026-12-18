-- AlterTable
ALTER TABLE "rubeus_crm_channels" ADD COLUMN     "branch_id" TEXT;

-- CreateIndex
CREATE INDEX "rubeus_crm_channels_branch_id_idx" ON "rubeus_crm_channels"("branch_id");

-- AddForeignKey
ALTER TABLE "rubeus_crm_channels" ADD CONSTRAINT "rubeus_crm_channels_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
