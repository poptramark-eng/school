export type GeographyImportActionState = {
  status: "idle" | "error" | "success";
  message: string;
  issues: Array<{ rowNumber: number | null; code: string; message: string }>;
  summary: { schools: number; nodesCreated: number; assignmentsCreated: number; assignmentsClosed: number; unchanged: number } | null;
};

export const INITIAL_GEOGRAPHY_IMPORT_STATE: GeographyImportActionState = {
  status: "idle",
  message: "",
  issues: [],
  summary: null
};
