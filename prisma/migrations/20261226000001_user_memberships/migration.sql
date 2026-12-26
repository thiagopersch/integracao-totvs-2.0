-- One account (unique e-mail) may belong to several organizations. Additive: nothing is dropped except
-- the "one analyst per user" index, replaced by "one per user in each organization".
CREATE TABLE IF NOT EXISTS "user_organizations" (
  "user_id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "role" "UserRoleLevel" NOT NULL DEFAULT 'USER',
  "status" BOOLEAN NOT NULL DEFAULT true,
  "theme_color" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_organizations_pkey" PRIMARY KEY ("user_id", "organization_id"),
  CONSTRAINT "user_organizations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "user_organizations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "user_organizations_organization_id_idx" ON "user_organizations"("organization_id");

INSERT INTO "user_organizations" ("user_id", "organization_id", "role", "status", "theme_color")
SELECT "id", "organization_id", "role", "status", "theme_color" FROM "users"
ON CONFLICT DO NOTHING;

-- Every new account gets the membership of its home organization, whatever inserted it.
CREATE OR REPLACE FUNCTION "add_home_membership"() RETURNS trigger AS $$
BEGIN
  INSERT INTO "user_organizations" ("user_id", "organization_id", "role", "status", "theme_color")
  VALUES (NEW."id", NEW."organization_id", NEW."role", NEW."status", NEW."theme_color")
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS "users_home_membership" ON "users";
CREATE TRIGGER "users_home_membership" AFTER INSERT ON "users" FOR EACH ROW EXECUTE FUNCTION "add_home_membership"();

DROP INDEX IF EXISTS "analysts_user_id_key";
CREATE UNIQUE INDEX IF NOT EXISTS "analysts_organization_id_user_id_key" ON "analysts"("organization_id", "user_id");

-- The general administrator of the application (lib/platform-admin-email.ts).
UPDATE "users" SET "is_platform_admin" = (lower("email") = 'thiagopersch@gmail.com');
