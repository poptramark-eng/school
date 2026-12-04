  const roleLinks = await prisma.membershipRole.findMany({
    where: { membershipId: profile.memberships[0].id },
    include: { role: { select: { code: true } } }
  });
  assert.deepEqual(roleLinks.map(({ role }) => role.code), ["COUNCIL_ADMIN"]);

  const context