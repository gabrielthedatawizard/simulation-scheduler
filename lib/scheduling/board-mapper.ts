import type { Area, Caregiver, Visit } from "@/components/panelo-ui/blocks/dashboard-pages/thirteen/data";
import type { Catalog, ScheduleEvent } from "./types";

/**
 * Maps API events (ISO timestamps, relational ids) onto the Panelo board
 * model (minutes from midnight, display strings). Times use UTC getters so
 * the seeded wall-clock times survive any viewer timezone.
 */

function minutesOf(iso: string): number {
  const d = new Date(iso);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

const ROOM_CHECK: Record<ScheduleEvent["status"], string | undefined> = {
  completed: "Room confirmed",
  "in-progress": "Checked in",
  confirmed: "Scheduled",
  missed: "No check-in recorded",
  "at-risk": "Not checked in",
};

export function mapApiEvents(events: ScheduleEvent[], catalog: Catalog): Visit[] {
  const roomsById = new Map(catalog.rooms.map((r) => [r.id, r]));
  const classesById = new Map(catalog.classGroups.map((c) => [c.id, c]));

  const mapped: Visit[] = events.map((event) => {
    const room = roomsById.get(event.roomId);
    const classGroup = classesById.get(event.classGroupId);
    const subjectName = event.subject ?? event.title.split(" · ").slice(1).join(" · ") ?? "";
    const serviceSubject = event.kind === "exam" && subjectName && !/exam/i.test(subjectName) ? `${subjectName} Exam` : subjectName;
    return {
      id: event.id,
      caregiver: event.teacherId,
      client: classGroup?.name ?? event.title,
      clientFull: event.title,
      service: room ? `${serviceSubject} · ${room.name}` : serviceSubject,
      area: (room?.block ?? "Main Block") as Area,
      start: minutesOf(event.start),
      end: minutesOf(event.end),
      status: event.status,
      evv: ROOM_CHECK[event.status],
      note: event.note,
    };
  });

  // Passing time between consecutive lessons of the same teacher (board dotted links).
  const byTeacher = new Map<string, Visit[]>();
  for (const visit of mapped) {
    const list = byTeacher.get(visit.caregiver) ?? [];
    list.push(visit);
    byTeacher.set(visit.caregiver, list);
  }
  for (const list of byTeacher.values()) {
    list.sort((a, b) => a.start - b.start);
    for (let i = 1; i < list.length; i++) {
      const gap = list[i].start - list[i - 1].end;
      if (gap > 0 && gap <= 30) list[i].drive = gap;
    }
  }

  return mapped;
}

export function mapCatalogTeacher(teacher: Catalog["teachers"][number]): Caregiver {
  return {
    id: teacher.id,
    name: teacher.name,
    role: teacher.department,
    area: teacher.homeBlock as Area,
    avatar: teacher.avatar,
    calledOut: teacher.calledOut ?? undefined,
  };
}
