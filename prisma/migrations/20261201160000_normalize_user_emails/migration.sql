-- E-mails are now saved in lowercase. Converts the existing ones, skipping any that would collide
-- with another account (those keep signing in with their original spelling).
UPDATE "users" u
SET "email" = lower(btrim(u."email")), "updated_at" = CURRENT_TIMESTAMP
WHERE u."email" <> lower(btrim(u."email"))
  AND NOT EXISTS (
    SELECT 1 FROM "users" o
    WHERE o."id" <> u."id" AND lower(btrim(o."email")) = lower(btrim(u."email"))
  );
