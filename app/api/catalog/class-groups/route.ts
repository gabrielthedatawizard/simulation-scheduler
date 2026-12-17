import { NextResponse } from "next/server";
import { z } from "zod";
import { createClassGroup, findOrCreateClassGroup } from "@/lib/scheduling/repository";

const schema = z.object({
  name: z.string().trim().min(1).max(80),
  level: z.string().trim().max(40).optional(),
});

/** POST /api/catalog/class-groups { name, level? }: find by name or create (level forces create with level). */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid class group", issues: parsed.error.issues }, { status: 400 });
  }
  const classGroup =
    parsed.data.level !== undefined
      ? await createClassGroup({ name: parsed.data.name, level: parsed.data.level || undefined })
      : await findOrCreateClassGroup(parsed.data.name);
  return NextResponse.json({ classGroup }, { status: 201 });
}
