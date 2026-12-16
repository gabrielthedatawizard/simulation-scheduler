import { NextResponse } from "next/server";
import { findClashes } from "@/lib/scheduling/clash";
import { events } from "@/lib/scheduling/store";
import { eventInputSchema } from "@/lib/scheduling/validation";

/**
 * POST /api/scheduling/clash-check
 * Dry-run the clash rules for a candidate event without saving it.
 * The future Python OR-Tools solver will sit behind this same boundary.
 */
export async function POST(request: Request) {
  const parsed = eventInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid event", issues: parsed.error.issues }, { status: 400 });
  }

  const clashes = findClashes(parsed.data, events);
  return NextResponse.json({ ok: clashes.length === 0, clashes });
}
