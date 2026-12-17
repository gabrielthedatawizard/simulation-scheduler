import { NextResponse } from "next/server";
import { z } from "zod";
import { createRoom } from "@/lib/scheduling/repository";

const schema = z.object({
  name: z.string().trim().min(1).max(120),
  block: z.string().trim().min(1).max(120),
  capacity: z.coerce.number().int().positive().max(1000).optional(),
});

/** POST /api/catalog/rooms: add a room. */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid room", issues: parsed.error.issues }, { status: 400 });
  }
  const room = await createRoom(parsed.data);
  return NextResponse.json({ room }, { status: 201 });
}
