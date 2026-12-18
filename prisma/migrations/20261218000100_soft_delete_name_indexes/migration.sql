-- Tags and roles are soft-deleted now: a deleted row keeps its name, so the name can no longer be unique in the
-- database (the services check the live rows). Plain indexes keep the name lookups fast.
DROP INDEX "roles_organization_id_name_key";
DROP INDEX "tags_organization_id_name_key";
CREATE INDEX "roles_organization_id_name_idx" ON "roles"("organization_id", "name");
CREATE INDEX "tags_organization_id_name_idx" ON "tags"("organization_id", "name");
