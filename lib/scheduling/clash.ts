import type { Clash, ScheduleEvent } from "./types";

/** True when two ISO time ranges overlap. Touching endpoints (end === start) do not clash. */
export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return new Date(aStart).getTime() < new Date(bEnd).getTime() && new Date(bStart).getTime() < new Date(aEnd).getTime();
}

/**
 * Find every clash between a candidate event and the existing schedule:
 * the same teacher, room or class group booked at an overlapping time.
 * This is the rule Panelo's "new visit" dialog checks in the UI; here it is
 * enforced server-side too, so the API can never double-book a resource.
 */
export function findClashes(candidate: Omit<ScheduleEvent, "id" | "status">, existing: ScheduleEvent[]): Clash[] {
  const clashes: Clash[] = [];

  for (const event of existing) {
    if (!overlaps(candidate.start, candidate.end, event.start, event.end)) continue;

    if (event.teacherId === candidate.teacherId) {
      clashes.push({
        resource: "teacher",
        eventId: event.id,
        message: `Teacher already has "${event.title}" at that time`,
      });
    }
    if (event.roomId === candidate.roomId) {
      clashes.push({
        resource: "room",
        eventId: event.id,
        message: `Room already booked for "${event.title}" at that time`,
      });
    }
    if (event.classGroupId === candidate.classGroupId) {
      clashes.push({
        resource: "classGroup",
        eventId: event.id,
        message: `Class already has "${event.title}" at that time`,
      });
    }
  }

  return clashes;
}
