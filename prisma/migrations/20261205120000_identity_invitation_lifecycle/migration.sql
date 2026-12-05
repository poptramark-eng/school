CREATE TYPE "identity_invitation_status" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

CREATE TABLE "identity_invitation" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "normalized_email" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "scope" "membership_scope" NOT NULL,
    "council_id" UUID,
    "school_id" UUID,
    "role_id" UUID NOT NULL,
    "membership_id" UUID,
    "invited_by_app_user_id" UUID NOT NULL,
    "auth_user_id" UUID,
    "status" "identity_invitation_status" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "identity_invitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "identity_invitation_membership_id_key" ON "identity_invitation"("membership_id");
CREATE INDEX "identity_invitation_normalized_email_status_idx" ON "identity_invitation"("normalized_email", "status");
CREATE INDEX "identity_invitation_auth_user_id_status_idx" ON "identity_invitation"("auth_user_id", "status");
CREATE INDEX "identity_invitation_expires_at_status_idx" ON "identity_invitation"("expires_at", "status");

ALTER TABLE "identity_invitation" ADD CONSTRAINT "identity_invitation_council_id_fkey"
  FOREIGN KEY ("council_id") REFERENCES "council"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "identity_invitation" ADD CONSTRAINT "identity_invitation_school_id_fkey"
  FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "identity_invitation" ADD CONSTRAINT "identity_invitation_role_id_fkey"
  FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "identity_invitation" ADD CONSTRAINT "identity_invitation_membership_id_fkey"
  FOREIGN KEY ("membership_id") REFERENCES "membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "identity_invitation" ADD CONSTRAINT "identity_invitation_invited_by_app_user_id_fkey"
  FOREIGN KEY ("invited_by_app_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "identity_invitation" ADD CONSTRAINT "identity_invitation_scope_target_check"
  CHECK (
    ("scope" = 'PLATFORM' AND "council_id" IS NULL AND "school_id" IS NULL) OR
    ("scope" = 'COUNCIL' AND "council_id" IS NOT NULL AND "school_id" IS NULL) OR
    ("scope" = 'SCHOOL' AND "school_id" IS NOT NULL AND "council_id" IS NULL)
  );
CREATE UNIQUE INDEX "identity_invitation_pending_scope_email_key"
  ON "identity_invitation" (
    "normalized_email",
    "scope",
    COALESCE("council_id", '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE("school_id", '00000000-0000-0000-0000-000000000000'::uuid)
  )
  WHERE "status" = 'PENDING';
