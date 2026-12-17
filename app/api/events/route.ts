import { NextResponse } from "next/server";
import { createEvent, getStorageBackend, listEvents, logActivity } from "@/lib/scheduling/repository";
import type { EventKind } from "@/lib/scheduling/types";
import { eventInputSchema } from "@/lib/scheduling/validation";

/** GET /api/events?kind=teaching|exam|meeting|other */
export async function GET(request: Request) {
  const kind = new URL(request.url).searchParams.get("kind") as EventKind | null;
  const events = await listEvents(kind);
  return NextResponse.json({ events, storage: getStorageBackend() });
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

  try {
    const result = await createEvent(parsed.data);
    if ("clashes" in result) {
      return NextResponse.json({ error: "Schedule clash", clashes: result.clashes }, { status: 409 });
    }
    await logActivity({
      actorType: "HUMAN",
      actorName: "Coordinator (dashboard)",
      action: "CREATE_EVENT",
      entityType: "ScheduleEvent",
      entityId: result.event.id,
      summary: `Created "${result.event.title}" (${result.event.kind}, ${result.event.start.slice(0, 10)}).`,
      result: `Event ${result.event.id} created.`,
      status: "EXECUTED",
    }).catch(() => undefined);
    return NextResponse.json({ event: result.event }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Could not create event. The teacher, room or class group may not exist." },
      { status: 400 }
    );
  }
}
