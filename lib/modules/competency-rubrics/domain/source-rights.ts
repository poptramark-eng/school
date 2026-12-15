export type CurriculumSourceRightsStatus =
  | "NOT_REVIEWED"
  | "PERMISSION_REQUIRED"
  | "PERMISSION_GRANTED"
  | "OPEN_LICENSE"
  | "RESTRICTED_REFERENCE_ONLY";

/**
 * Content verification is not a licence. Missing, unknown or restrictive
 * rights decisions must fail closed before any source descriptor is copied.
 */
export function isCurriculumSourceRightsApproved(
  status: string | null | undefined
): status is "PERMISSION_GRANTED" | "OPEN_LICENSE" {
  return status === "PERMISSION_GRANTED" || status === "OPEN_LICENSE";
}
