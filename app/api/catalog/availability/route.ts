import { NextResponse } from "next/server";
import { z } from "zod";
import { createAvailability, listAvailability } from "@/lib/scheduling/repository";

const schema = z
  .object({
    teacherId: z.string().min(1),
    weekday: z.number().int().min(0).max(6),
    startMinute: z.number().int().min(0).max(1440),
    endMinute: z.number().int().min(0).max(1440),
  })
  .refine((v) => v.endMinute > v.startMinute, { message: "endMinute must be after startMinute", path: ["endMinute"] });

/** GET /api/catalog/availability: weekly teacher availability windows. */
export async function GET() {
  return NextResponse.json({ availability: await listAvailability() });
}

/** POST /api/catalog/availability: add an availability window. */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid availability", issues: parsed.error.issues }, { status: 400 });
  }
  try {
    const availability = await createAvailability(parsed.data);
    return NextResponse.json({ availability }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Could not save availability. It may duplicate an existing window." }, { status: 400 });
  }
}
