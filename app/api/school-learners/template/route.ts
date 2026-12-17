import { createLearnerRegisterTemplate } from "@/lib/schools/learner-register-workbook";

export async function GET() {
  const workbook = createLearnerRegisterTemplate();
  return new Response(workbook as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="softflix-learner-register-template.xlsx"',
      "Cache-Control": "no-store"
    }
  });
}
