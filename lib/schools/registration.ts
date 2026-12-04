export type SchoolRegistrationInput = {
  schoolName: string;
  schoolType: "PUBLIC" | "PRIVATE";
  officialCode: string | null;
  displayName: string;
  email: string;
  password: string;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

export function parseSchoolRegistrationInput(input: {
  schoolName: unknown;
  schoolType: unknown;
  officialCode: unknown;
  displayName: unknown;
  email: unknown;
  password: unknown;
}): SchoolRegistrationInput | null {
  const schoolName = text(input.schoolName);
  const schoolType = input.schoolType === "PUBLIC" || input.schoolType === "PRIVATE" ? input.schoolType : null;
  const officialCode = text(input.officialCode).toUpperCase() || null;
  const displayName = text(input.displayName);
  const email = text(input.email).toLowerCase();
  const password = typeof input.password === "string" ? input.password : "";

  if (schoolName.length < 3 || schoolName.length > 180) return null;
  if (!schoolType) return null;
  if (officialCode && (officialCode.length > 40 || !/^[A-Z0-9][A-Z0-9./ -]*$/.test(officialCode))) return null;
  if (displayName.length < 2 || displayName.length > 120) return null;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (password.length < 10 || password.length > 1024) return null;

  return { schoolName, schoolType, officialCode, displayName, email, password };
}

export function slugifyCouncilName(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}
