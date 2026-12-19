import { NextResponse } from "next/server";
import { z } from "zod";
import { createRequirement, listRequirements } from "@/lib/scheduling/repository";

const schema = z.object({
  termId: z.string().min(1).optional(),
  classGroupId: z.string().min(1),
  subjectId: z.string().min(1).optional(),
  teacherId: z.string().min(1).optional(),
  kind: z.enum(["teaching", "exam", "meeting", "other"]).default("teaching"),
  lessonsPerWeek: z.number().int().min(1).max(40),
  durationMinutes: z.number().int().min(5).max(480).default(60),
});

/** GET /api/catalog/requirements: solver inputs with display names. */
export async function GET() {
  return NextResponse.json({ requirements: await listRequirements() });
}

/** POST /api/catalog/requirements: add a weekly lesson requirement. */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid requirement", issues: parsed.error.issues }, { status: 400 });
  }
  try {
    const requirement = await createRequirement(parsed.data);
    return NextResponse.json({ requirement }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not save the requirement. Check the class, subject, and teacher exist." }, { status: 400 });
  }
}
