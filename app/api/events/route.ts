import { NextResponse } from "next/server";
import { findClashes } from "@/lib/scheduling/clash";
import { events } from "@/lib/scheduling/store";
import type { EventKind, ScheduleEvent } from "@/lib/scheduling/types";
import { eventInputSchema } from "@/lib/scheduling/validation";

/** GET /api/events?kind=teaching|exam|meeting|other */
export function GET(request: Request) {
  const kind = new URL(request.url).searchParams.get("kind") as EventKind | null;
  const list = kind ? events.filter((e) => e.kind === kind) : events;
  return NextResponse.json({ events: list, storage: process.env.DATABASE_URL ? "postgres" : "memory-demo" });
}

/**
 * POST /api/events
 * Creates a lesson/exam/meeting after a server-side clash check.
 * Returns 409 with the clashes if the teacher, room or class group is busy.
 */
export async function POST(request: Request) {
  const parsed = eventInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid event", issues: parsed.error.issues }, { status: 400 });
  }

  const clashes = findClashes(parsed.data, events);
  if (clashes.length > 0) {
    return NextResponse.json({ error: "Schedule clash", clashes }, { status: 409 });
  }

  const event: ScheduleEvent = {
    ...parsed.data,
    id: `evt-${Date.now().toString(36)}`,
    status: "confirmed",
  };
  events.push(event);
  return NextResponse.json({ event }, { status: 201 });
}
