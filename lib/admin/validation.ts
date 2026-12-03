const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CouncilAdminProvisionInput = {
  authUserId: string;
  displayName: string;
  email: string;
  councilId: string;
  reason: string;
};

export function parseCouncilAdminProvisionInput(input: {
  authUserId: unknown;
  displayName: unknown;
  email: unknown;
  councilId: unknown;
  reason: unknown;
}): CouncilAdminProvisionInput | null {
  const authUserId = String(input.authUserId ?? "").trim();
  const displayName = String(input.displayName ?? "").trim().replace(/\s+/g, " ");
  const email = String(input.email ?? "").trim().toLowerCase();
  const councilId = String(input.councilId ?? "").trim();
  const reason = String(input.reason ?? "").trim();
  if (!UUID_PATTERN.test(authUserId) || !UUID_PATTERN.test(councilId)) return null;
  if (displayName.length < 2 || displayName.length > 120) return null;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (reason.length < 8 || reason.length > 500) return null;
  return { authUserId, displayName, email, councilId, reason };
}

export type SchoolAdminProvisionInput = {
  authUserId: string;
  displayName: string;
  email: string;
  schoolId: string;
  reason: string;
};

export function parseSchoolAdminProvisionInput(input: {
  authUserId: unknown;
  displayName: unknown;
  email: unknown;
  schoolId: unknown;
  reason: unknown;
}): SchoolAdminProvisionInput | null {
  const authUserId = String(input.authUserId ?? "").trim();
  const displayName = String(input.displayName ?? "").trim().replace(/\\s+/g, " ");
  const email = String(input.email ?? "").trim().toLowerCase();
  const schoolId = String(input.schoolId ?? "").trim();
  const reason = String(input.reason ?? "").trim();
  if (!UUID_PATTERN.test(authUserId) || !UUID_PATTERN.test(schoolId)) return null;
  if (displayName.length < 2 || displayName.length > 120) return null;
  if (email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) return null;
  if (reason.length < 8 || reason.length > 500) return null;
  return { authUserId, displayName, email, schoolId, reason };
}
