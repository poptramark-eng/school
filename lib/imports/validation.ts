import type { WorkbookCell } from "@/lib/imports/xlsx";

export type ImportedMark = {
  markState: "RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED" | "INVALID";
  numericMark: string | null;
};

export function parseWorkbookMark(cell: WorkbookCell | undefined, maxMark: string): ImportedMark {
  if (!cell || cell.type === "blank") return { markState: "MISSING", numericMark: null };
  if (cell.type === "error") return { markState: "INVALID", numericMark: null };
  const rawValue = cell.type === "formula" ? cell.cachedValueText : cell.rawText;
  if (rawValue === null) return { markState: cell.type === "formula" ? "INVALID" : "MISSING", numericMark: null };
  const raw = rawValue.trim();
  if (!raw) return { markState: cell.type === "formula" ? "INVALID" : "MISSING", numericMark: null };
  const state = raw.toUpperCase().replace(/[\s-]+/g, "_");
  if (state === "MISSING") return { markState: "MISSING", numericMark: null };
  if (state === "EXEMPT") return { markState: "EXEMPT", numericMark: null };
  if (state === "NOT_ASSESSED") return { markState: "NOT_ASSESSED", numericMark: null };
  if (!/^\d+(?:\.\d{1,3})?$/.test(raw)) return { markState: "INVALID", numericMark: null };
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > Number(maxMark)) return { markState: "INVALID", numericMark: null };
  return { markState: "RECORDED", numericMark: value.toFixed(3).replace(/\.?(0+)$/, "") };
}
