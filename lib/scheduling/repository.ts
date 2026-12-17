import { prisma } from "@/lib/prisma";
import { findClashes } from "./clash";
import { classGroups as memoryClassGroups, events as memoryEvents, rooms as memoryRooms, teachers as memoryTeachers } from "./store";
import type { Catalog, CatalogTeacher, ClassGroup, Clash, EventKind, Room, ScheduleEvent, Teacher } from "./types";
import type { EventInput } from "./validation";

export type StorageBackend = "postgres" | "memory-demo";

/** Postgres when DATABASE_URL is configured (Supabase in production), in-memory demo store otherwise. */
export function getStorageBackend(): StorageBackend {
  return process.env.DATABASE_URL ? "postgres" : "memory-demo";
}

type CreateResult = { event: ScheduleEvent } | { clashes: Clash[] };

const KIND_TO_DB: Record<EventKind, "TEACHING" | "EXAM" | "MEETING" | "OTHER"> = {
  teaching: "TEACHING",
  exam: "EXAM",
  meeting: "MEETING",
  other: "OTHER",
};
const KIND_FROM_DB: Record<string, EventKind> = {
  TEACHING: "teaching",
  EXAM: "exam",
  MEETING: "meeting",
  OTHER: "other",
};
const STATUS_TO_DB: Record<string, "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "MISSED" | "AT_RISK"> = {
  confirmed: "CONFIRMED",
  "in-progress": "IN_PROGRESS",
  completed: "COMPLETED",
  missed: "MISSED",
  "at-risk": "AT_RISK",
};
const STATUS_FROM_DB: Record<string, ScheduleEvent["status"]> = {
  CONFIRMED: "confirmed",
  IN_PROGRESS: "in-progress",
  COMPLETED: "completed",
  MISSED: "missed",
  AT_RISK: "at-risk",
};

type EventRow = {
  id: string;
  kind: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  status: string;
  note: string | null;
  teacherId: string;
  roomId: string;
  classGroupId: string;
  subject: { name: string } | null;
};

function toApiEvent(row: EventRow): ScheduleEvent {
  return {
    id: row.id,
    kind: KIND_FROM_DB[row.kind] ?? "other",
    title: row.title,
    subject: row.subject?.name,
    teacherId: row.teacherId,
    roomId: row.roomId,
    classGroupId: row.classGroupId,
    start: row.startsAt.toISOString(),
    end: row.endsAt.toISOString(),
    status: STATUS_FROM_DB[row.status] ?? "confirmed",
    note: row.note ?? undefined,
  };
}

const eventInclude = { subject: { select: { name: true } } } as const;

async function listEventsDb(kind?: EventKind | null): Promise<ScheduleEvent[]> {
  const rows = await prisma.scheduleEvent.findMany({
    where: kind ? { kind: KIND_TO_DB[kind] } : undefined,
    include: eventInclude,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
  });
  return rows.map(toApiEvent);
}

async function findClashesDb(candidate: EventInput): Promise<Clash[]> {
  const start = new Date(candidate.start);
  const end = new Date(candidate.end);
  const rows = await prisma.scheduleEvent.findMany({
    where: {
      startsAt: { lt: end },
      endsAt: { gt: start },
      OR: [{ teacherId: candidate.teacherId }, { roomId: candidate.roomId }, { classGroupId: candidate.classGroupId }],
    },
    include: eventInclude,
  });
  return findClashes(candidate, rows.map(toApiEvent));
}

async function resolveTermId(start: Date, end: Date): Promise<string> {
  const containing = await prisma.term.findFirst({
    where: { startsAt: { lte: start }, endsAt: { gte: end } },
    orderBy: { startsAt: "desc" },
  });
  const term = containing ?? (await prisma.term.findFirst({ orderBy: { startsAt: "desc" } }));
  if (!term) throw new Error("No term exists yet. Run the database seed first (npx prisma db seed).");
  return term.id;
}

async function createEventDb(input: EventInput): Promise<CreateResult> {
  const clashes = await findClashesDb(input);
  if (clashes.length > 0) return { clashes };

  const start = new Date(input.start);
  const end = new Date(input.end);
  const termId = await resolveTermId(start, end);

  let subjectId: string | undefined;
  if (input.subject) {
    const subject =
      (await prisma.subject.findFirst({ where: { name: input.subject } })) ??
      (await prisma.subject.create({ data: { name: input.subject } }));
    subjectId = subject.id;
  }

  try {
    const row = await prisma.scheduleEvent.create({
      data: {
        termId,
        kind: KIND_TO_DB[input.kind],
        status: STATUS_TO_DB.confirmed,
        title: input.title,
        subjectId,
        teacherId: input.teacherId,
        roomId: input.roomId,
        classGroupId: input.classGroupId,
        startsAt: start,
        endsAt: end,
      },
      include: eventInclude,
    });
    return { event: toApiEvent(row) };
  } catch (error) {
    // A database exclusion constraint can still reject a race between the
    // clash check and the insert. Surface it as clashes, not a 500.
    const message = error instanceof Error ? error.message : "";
    if (/no_teacher_overlap|conflicting key value/i.test(message)) {
      return { clashes: await findClashesDb(input) };
    }
    throw error;
  }
}

async function getCatalogDb(): Promise<Catalog> {
  const [teachers, rooms, classGroups] = await Promise.all([
    prisma.teacher.findMany({ orderBy: { name: "asc" } }),
    prisma.room.findMany({ orderBy: [{ block: "asc" }, { name: "asc" }] }),
    prisma.classGroup.findMany({ orderBy: { name: "asc" } }),
  ]);
  return {
    teachers: teachers.map((t) => ({
      id: t.id,
      name: t.name,
      department: t.department,
      homeBlock: t.homeBlock,
      avatar: t.avatar ?? undefined,
      calledOut: t.calledOut,
    })),
    rooms: rooms.map((r) => ({ id: r.id, name: r.name, block: r.block, capacity: r.capacity ?? undefined })),
    classGroups: classGroups.map((g) => ({ id: g.id, name: g.name, level: g.level ?? undefined })),
  };
}

async function findOrCreateClassGroupDb(name: string): Promise<ClassGroup> {
  const toGroup = (g: { id: string; name: string; level: string | null }): ClassGroup => ({
    id: g.id,
    name: g.name,
    level: g.level ?? undefined,
  });
  const existing = await prisma.classGroup.findFirst({ where: { name } });
  if (existing) return toGroup(existing);
  const level = /^Form\s+\d+/i.exec(name)?.[0];
  return toGroup(await prisma.classGroup.create({ data: { name, level: level ?? null } }));
}

/* ------------------------------ Memory fallback ------------------------------ */

function mapMemoryTeacher(t: Teacher): CatalogTeacher {
  return { ...t, homeBlock: "Main Block", calledOut: null };
}

function createEventMemory(input: EventInput): CreateResult {
  const clashes = findClashes(input, memoryEvents);
  if (clashes.length > 0) return { clashes };
  const event: ScheduleEvent = { ...input, id: `evt-${Date.now().toString(36)}`, status: "confirmed" };
  memoryEvents.push(event);
  return { event };
}

function findOrCreateClassGroupMemory(name: string): ClassGroup {
  const existing = memoryClassGroups.find((c) => c.name === name);
  if (existing) return existing;
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const created: ClassGroup = { id: `c-${slug || "group"}`, name, level: /^Form\s+\d+/i.exec(name)?.[0] };
  memoryClassGroups.push(created);
  return created;
}

/* --------------------------------- Public API -------------------------------- */

export async function listEvents(kind?: EventKind | null): Promise<ScheduleEvent[]> {
  if (getStorageBackend() === "postgres") return listEventsDb(kind);
  return kind ? memoryEvents.filter((e) => e.kind === kind) : [...memoryEvents];
}

export async function findEventClashes(candidate: EventInput): Promise<Clash[]> {
  if (getStorageBackend() === "postgres") return findClashesDb(candidate);
  return findClashes(candidate, memoryEvents);
}

export async function createEvent(input: EventInput): Promise<CreateResult> {
  if (getStorageBackend() === "postgres") return createEventDb(input);
  return createEventMemory(input);
}

export async function getCatalog(): Promise<Catalog> {
  if (getStorageBackend() === "postgres") return getCatalogDb();
  return {
    teachers: memoryTeachers.map(mapMemoryTeacher),
    rooms: memoryRooms,
    classGroups: memoryClassGroups,
  };
}

export async function findOrCreateClassGroup(name: string): Promise<ClassGroup> {
  if (getStorageBackend() === "postgres") return findOrCreateClassGroupDb(name);
  return findOrCreateClassGroupMemory(name);
}
