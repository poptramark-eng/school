import { createApplicationPrisma } from "@/lib/db/prisma";

export async function acceptPendingIdentityInvitation(authUserId: string, email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return "not_invited" as const;
  const prisma = createApplicationPrisma();
  try {
    return await prisma.$transaction(async (tx) => {
      const invitation = await tx.identityInvitation.findFirst({
        where: { authUserId, normalizedEmail, status: "PENDING" },
        orderBy: { createdAt: "desc" },
        select: {
          id: true, scope: true, councilId: true, schoolId: true, expiresAt: true,
          membershipId: true, invitedByAppUserId: true
        }
      });
      if (!invitation) return "not_invited" as const;
      if (invitation.expiresAt <= new Date()) {
        await tx.identityInvitation.update({ where: { id: invitation.id }, data: { status: "EXPIRED" } });
        return "expired" as const;
      }
      if (!invitation.membershipId) return "invalid_invitation" as const;

      const membership = await tx.membership.findUnique({
        where: { id: invitation.membershipId },
        select: { id: true, appUserId: true, scope: true, status: true, councilId: true, schoolId: true }
      });
      if (!membership || membership.status !== "INVITED" || membership.scope !== invitation.scope ||
          membership.councilId !== invitation.councilId || membership.schoolId !== invitation.schoolId) {
        return "membership_unavailable" as const;
      }

      if (membership.scope === "COUNCIL" && membership.councilId) {
        const council = await tx.council.findUnique({ where: { id: membership.councilId }, select: { status: true } });
        if (!council || council.status !== "ACTIVE") return "organisation_unavailable" as const;
      } else if (membership.scope === "SCHOOL" && membership.schoolId) {
        const school = await tx.school.findUnique({ where: { id: membership.schoolId }, select: { status: true } });
        if (!school || school.status !== "ACTIVE") return "organisation_unavailable" as const;
      } else if (membership.scope !== "PLATFORM") {
        return "invalid_invitation" as const;
      }

      await tx.membership.update({ where: { id: membership.id }, data: { status: "ACTIVE" } });
      await tx.identityInvitation.update({
        where: { id: invitation.id },
        data: { status: "ACCEPTED", acceptedAt: new Date() }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: membership.appUserId,
          scopeType: invitation.scope,
          scopeId: invitation.councilId ?? invitation.schoolId,
          action: "IDENTITY_INVITATION_ACCEPTED",
          resourceType: "MEMBERSHIP",
          resourceId: membership.id,
          reason: "Invitee completed the verified Supabase Auth invitation flow.",
          afterRef: { invitationId: invitation.id, membershipId: membership.id }
        }
      });
      return "accepted" as const;
    }, { isolationLevel: "Serializable" });
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
