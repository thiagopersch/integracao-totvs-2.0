-- Additive: new usage for the AI instructions of the permissions query (TBC > validate permissions).
ALTER TYPE "AiInstructionUsage" ADD VALUE IF NOT EXISTS 'PERMISSION_SQL' BEFORE 'WEB_SEARCH';
