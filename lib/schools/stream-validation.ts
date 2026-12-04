export type SchoolStreamInput = { code: string; name: string };

export function parseSchoolStreamInput(input: { code: unknown; name: unknown }): SchoolStreamInput | null {
  const code = typeof input.code === "string" ? input.code.trim().toUpperCase() : "";
  const name = typeof input.name === "string" ? input.name.trim().replace(/\\s+/g, " ") : "";
  if (!/^[A-Z0-9][A-Z0-9_-]{0,19}$/.test(code)) return null;
  if (name.length < 2 || name.length > 80) return null;
  return { code, name };
}
