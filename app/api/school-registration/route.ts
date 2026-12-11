import { NextResponse } from "next/server";
import { registerSchoolFromForm } from "@/lib/schools/registration-service";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  let requestOrigin: string;
  try {
    requestOrigin = new URL(request.url).origin;
    if (!origin || new URL(origin).origin !== requestOrigin) {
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

  const result = await registerSchoolFromForm(formData);
  return NextResponse.json(result, { status: result.kind === "success" ? 200 : 400 });
}
