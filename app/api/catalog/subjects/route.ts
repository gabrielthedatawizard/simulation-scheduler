import { NextResponse } from "next/server";
import { z } from "zod";
import { createSubject } from "@/lib/scheduling/repository";

const schema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().max(20).optional(),
});

/** POST /api/catalog/subjects: add a subject. */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid subject", issues: parsed.error.issues }, { status: 400 });
  }
  const subject = await createSubject(parsed.data);
  return NextResponse.json({ subject }, { status: 201 });
}
