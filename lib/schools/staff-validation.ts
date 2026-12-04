export type SchoolTeacherInput = { displayName: string; email: string };

export function parseSchoolTeacherInput(input: { displayName: unknown; email: unknown }): SchoolTeacherInput | null {
  const displayName = typeof input.displayName === "string" ? input.displayName.trim().replace(/\\s+/g, " ") : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (displayName.length < 2 || displayName.length > 120) return null;
  if (email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) return null;
  return { displayName, email };
}
