export type IdentityInvitationSelection<T> =
  | { kind: "selected"; invitation: T }
  | { kind: "none" }
  | { kind: "ambiguous" }
  | { kind: "mismatch" };

export function selectIdentityInvitation<T extends { id: string }>(
  candidates: readonly T[],
  requestedId?: string | null
): IdentityInvitationSelection<T> {
  if (requestedId) {
    const invitation = candidates.find((candidate) => candidate.id === requestedId);
    return invitation ? { kind: "selected", invitation } : { kind: "mismatch" };
  }
  if (candidates.length === 0) return { kind: "none" };
  if (candidates.length > 1) return { kind: "ambiguous" };
  return { kind: "selected", invitation: candidates[0] };
}
