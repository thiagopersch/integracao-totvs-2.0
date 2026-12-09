-- Additive: sources whose site refuses downloads are consulted through web search.
ALTER TYPE "DataSourceSyncStatus" ADD VALUE IF NOT EXISTS 'WEB';
