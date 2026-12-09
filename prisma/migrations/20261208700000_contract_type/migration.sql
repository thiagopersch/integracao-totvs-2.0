CREATE TYPE "ContractType" AS ENUM ('COMMIT', 'CLOSED_SCOPE');

ALTER TABLE "client_contracts" ADD COLUMN "type" "ContractType";
