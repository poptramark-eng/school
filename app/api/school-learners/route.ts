import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { enrolSchoolLearnerFromForm } from "@/lib/schools/learner-enrolment-service";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  try {
    if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
      return NextResponse.json({ kind: "error", code: "forbidden" }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ kind: "error", code: "forbidden" }, { status: 403 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ kind: "error", code: "invalid_input" }, { status: 400 });
  }

  const result = await enrolSchoolLearnerFromForm(formData);
  if (result.kind === "success") {
    const schoolId = String(formData.get("schoolId") ?? "");
    revalidatePath("/workspace/schools/" + schoolId);
    revalidatePath("/workspace/schools/" + schoolId + "/learners");
  }
  const status = result.kind === "success" ? 200 : result.code === "unauthenticated" ? 401 : 400;
  return NextResponse.json(result, { status });
}
