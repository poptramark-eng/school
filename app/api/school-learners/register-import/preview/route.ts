import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { parseLearnerRegisterWorkbook, LearnerRegisterWorkbookError } from "@/lib/schools/learner-register-workbook";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  try {
    if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
      return NextResponse.json({ ok: false, code: "forbidden", message: "The upload origin could not be verified." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ ok: false, code: "forbidden", message: "The upload origin could not be verified." }, { status: 403 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ ok: false, code: "invalid_input", message: "The upload form could not be read." }, { status: 400 });
  }

  const schoolId = String(formData.get("schoolId") ?? "");
  const file = formData.get("file");
  if (!UUID.test(schoolId) || !(file instanceof File) || file.size < 22 ||
      file.size > MAX_UPLOAD_BYTES || !file.name.toLowerCase().endsWith(".xlsx")) {
    return NextResponse.json({ ok: false, code: "invalid_file", message: "Choose an XLSX workbook no larger than 8 MiB." }, { status: 400 });
  }

  let authUserId: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (!result.error) authUserId = result.data.user?.id ?? null;
  } catch {
    authUserId = null;
  }
  if (!authUserId) {
    return NextResponse.json({ ok: false, code: "unauthenticated", message: "Sign in again before importing a register." }, { status: 401 });
  }

  const prisma = createApplicationPrisma();
  try {
    const allowed = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId!);
      if (!actor || actor.status !== "ACTIVE") return false;
      const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
      if (!context || !hasPermission(context, "school.learners.manage")) return false;
      const school = await tx.school.findFirst({ where: { id: schoolId, status: "ACTIVE" }, select: { id: true } });
      return Boolean(school);
    });
    if (!allowed) {
      return NextResponse.json({ ok: false, code: "forbidden", message: "You do not have permission to manage this school's learner register." }, { status: 403 });
    }

    const rows = parseLearnerRegisterWorkbook(new Uint8Array(await file.arrayBuffer()));
    return NextResponse.json({ ok: true, rows });
  } catch (error) {
    if (error instanceof LearnerRegisterWorkbookError) {
      return NextResponse.json({ ok: false, code: error.code.toLowerCase(), message: error.message }, { status: 400 });
    }
    console.error("Learner register workbook parsing failed", { code: error instanceof Error ? error.name : "UNKNOWN" });
    return NextResponse.json({ ok: false, code: "workbook_unavailable", message: "The workbook could not be processed. Check the file and try again." }, { status: 500 });
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
