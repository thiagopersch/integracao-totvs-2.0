ALTER TABLE "expenses" ADD COLUMN "reimbursable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "recurring" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "receipt_url" TEXT,
ADD COLUMN "receipt_name" TEXT;
