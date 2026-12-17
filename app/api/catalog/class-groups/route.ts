import { NextResponse } from "next/server";
import { z } from "zod";
import { findOrCreateClassGroup } from "@/lib/scheduling/repository";

const schema = z.object({ name: z.string().trim().min(1).max(80) });

/** POST /api/catalog/class-groups { name }: find a class group by name or create it. */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid class group", issues: parsed.error.issues }, { status: 400 });
  }
  const classGroup = await findOrCreateClassGroup(parsed.data.name);
  return NextResponse.json({ classGroup }, { status: 201 });
}
