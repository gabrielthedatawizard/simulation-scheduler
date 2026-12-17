import { NextResponse } from "next/server";
import { z } from "zod";
import { createTeacher } from "@/lib/scheduling/repository";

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
  const teacher = await createTeacher(parsed.data);
  return NextResponse.json({ teacher }, { status: 201 });
}
