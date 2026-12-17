import { NextResponse } from "next/server";
import { z } from "zod";
import { createTeacher, DuplicateTeacherError } from "@/lib/scheduling/repository";

const schema = z.object({
  name: z.string().trim().min(1).max(120),
  department: z.string().trim().min(1).max(120),
  homeBlock: z.string().trim().min(1).max(120).default("Main Block"),
  avatar: z.string().trim().max(600).optional(),
});

/** POST /api/catalog/teachers: add a teacher. */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid teacher", issues: parsed.error.issues }, { status: 400 });
  }
  try {
    const teacher = await createTeacher(parsed.data);
    return NextResponse.json({ teacher }, { status: 201 });
  } catch (error) {
    if (error instanceof DuplicateTeacherError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    throw error;
  }
}
