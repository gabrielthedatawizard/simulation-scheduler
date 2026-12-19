import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { findClashes } from "./clash";
import {
  auditEntries as memoryAudit,
  availability as memoryAvailability,
  classGroups as memoryClassGroups,
  events as memoryEvents,
  requirements as memoryRequirements,
  rooms as memoryRooms,
  subjects as memorySubjects,
  teachers as memoryTeachers,
  termConfig as memoryTermConfig,
} from "./store";
import type {
  AgentStats,
  AuditEntry,
  Catalog,
  CatalogTeacher,
  ClassGroup,
  Clash,
  EventKind,
  ResolvedScheduleScope,
  Room,
  ScheduleEvent,
  LessonRequirement,
  RequirementView,
  ScheduleQueryResult,
  ScheduleScopeInput,
  Subject,
  Teacher,
  TeacherAvailability,
  TermConfig,
} from "./types";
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
  const [teachers, rooms, classGroups, subjects] = await Promise.all([
    prisma.teacher.findMany({ orderBy: { name: "asc" } }),
    prisma.room.findMany({ orderBy: [{ block: "asc" }, { name: "asc" }] }),
    prisma.classGroup.findMany({ orderBy: { name: "asc" } }),
    prisma.subject.findMany({ orderBy: { name: "asc" } }),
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
    rooms: rooms.map((r) => ({ id: r.id, name: r.name, block: r.block, capacity: r.capacity ?? undefined, roomType: r.roomType })),
    classGroups: classGroups.map((g) => ({ id: g.id, name: g.name, level: g.level ?? undefined, size: g.size ?? undefined })),
    subjects: subjects.map((s) => ({ id: s.id, name: s.name, code: s.code ?? undefined })),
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

/* ------------------------- Scoped schedule retrieval ------------------------ */

type DateCount = { date: string; count: number };

const DAY_MS = 86_400_000;
const dateOnlyRe = /^\d{4}-\d{2}-\d{2}$/;

function addDays(dateStr: string, days: number): string {
  return new Date(Date.parse(`${dateStr}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function dayBounds(dateStr: string): { from: string; toExclusive: string } {
  return { from: `${dateStr}T00:00:00.000Z`, toExclusive: `${addDays(dateStr, 1)}T00:00:00.000Z` };
}

function mondayOf(dateStr: string): string {
  const dow = new Date(Date.parse(`${dateStr}T00:00:00.000Z`)).getUTCDay();
  return addDays(dateStr, -((dow + 6) % 7));
}

function parseFrom(value?: string): string | undefined {
  if (!value) return undefined;
  return dateOnlyRe.test(value) ? `${value}T00:00:00.000Z` : new Date(value).toISOString();
}

function parseToExclusive(value?: string): string | undefined {
  if (!value) return undefined;
  return dateOnlyRe.test(value) ? `${addDays(value, 1)}T00:00:00.000Z` : new Date(value).toISOString();
}

async function getEventDateCounts(): Promise<DateCount[]> {
  if (getStorageBackend() === "postgres") {
    const rows = await prisma.$queryRaw<{ day: Date; count: number }[]>`
      SELECT CAST("startsAt" AT TIME ZONE 'UTC' AS date) AS day, COUNT(*)::int AS count
      FROM "ScheduleEvent" GROUP BY 1 ORDER BY 1`;
    return rows.map((r) => ({ date: new Date(r.day).toISOString().slice(0, 10), count: Number(r.count) }));
  }
  const counts = new Map<string, number>();
  for (const e of memoryEvents) {
    const d = e.start.slice(0, 10);
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count }));
}

function latestDayOf(counts: DateCount[]): DateCount | null {
  if (counts.length === 0) return null;
  return [...counts].sort((a, b) => b.count - a.count || b.date.localeCompare(a.date))[0];
}

async function fetchScopedEvents(
  range: { from?: string; toExclusive?: string; termId?: string },
  input: ScheduleScopeInput
): Promise<ScheduleEvent[]> {
  if (getStorageBackend() === "postgres") {
    const where: Prisma.ScheduleEventWhereInput = {};
    if (range.termId) where.termId = range.termId;
    else if (range.from || range.toExclusive) {
      where.startsAt = {
        ...(range.from ? { gte: new Date(range.from) } : {}),
        ...(range.toExclusive ? { lt: new Date(range.toExclusive) } : {}),
      };
    }
    if (input.kind) where.kind = KIND_TO_DB[input.kind];
    if (input.teacherId) where.teacherId = input.teacherId;
    if (input.classGroupId) where.classGroupId = input.classGroupId;
    if (input.roomId) where.roomId = input.roomId;
    if (input.subject) where.subject = { name: { equals: input.subject, mode: "insensitive" } };
    const rows = await prisma.scheduleEvent.findMany({
      where,
      include: eventInclude,
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    });
    return rows.map(toApiEvent);
  }
  return memoryEvents.filter((e) => {
    if (range.termId) return false;
    if (range.from && new Date(e.start).getTime() < Date.parse(range.from)) return false;
    if (range.toExclusive && new Date(e.start).getTime() >= Date.parse(range.toExclusive)) return false;
    if (input.kind && e.kind !== input.kind) return false;
    if (input.teacherId && e.teacherId !== input.teacherId) return false;
    if (input.classGroupId && e.classGroupId !== input.classGroupId) return false;
    if (input.roomId && e.roomId !== input.roomId) return false;
    if (input.subject && !(e.subject ?? "").toLowerCase().includes(input.subject.toLowerCase())) return false;
    return true;
  });
}

/**
 * Retrieve events for an explicit scope. Dates are UTC calendar dates.
 * With fallbackToLatestDay, an empty scoped result falls back to the
 * busiest scheduled day and says so in scope.fallbackUsed. Callers must
 * surface that label instead of calling the fallback "today".
 */
export async function querySchedule(
  input: ScheduleScopeInput & { fallbackToLatestDay?: boolean } = {}
): Promise<ScheduleQueryResult> {
  const availableDates = await getEventDateCounts();
  const todayUtc = new Date().toISOString().slice(0, 10);
  const mode = input.mode ?? (input.date ? "date" : input.from || input.to ? "range" : "all");

  let scope: ResolvedScheduleScope;
  let range: { from?: string; toExclusive?: string; termId?: string } = {};

  if (mode === "today" || mode === "date") {
    const anchor = input.date ?? todayUtc;
    range = dayBounds(anchor);
    scope = { mode, anchorDate: anchor, ...range, label: `${mode === "today" ? "Today" : "Date"} ${anchor} (UTC)` };
  } else if (mode === "week") {
    const anchor = input.date ?? todayUtc;
    const monday = mondayOf(anchor);
    range = { from: `${monday}T00:00:00.000Z`, toExclusive: `${addDays(monday, 7)}T00:00:00.000Z` };
    scope = { mode, anchorDate: anchor, ...range, label: `Week of ${monday} (Mon to Sun, UTC)` };
  } else if (mode === "range") {
    range = { from: parseFrom(input.from), toExclusive: parseToExclusive(input.to) };
    scope = {
      mode,
      anchorDate: (range.from ?? todayUtc).slice(0, 10),
      ...range,
      label: `Range ${range.from ?? "open"} to ${range.toExclusive ?? "open"} (exclusive end, UTC)`,
    };
  } else if (mode === "latest-day") {
    const latest = latestDayOf(availableDates);
    const anchor = latest?.date ?? todayUtc;
    range = dayBounds(anchor);
    scope = { mode, anchorDate: anchor, ...range, label: `Latest scheduled day ${anchor} (UTC, most events)` };
  } else if (mode === "term") {
    if (getStorageBackend() === "postgres") {
      const anchorInstant = new Date(`${input.date ?? todayUtc}T00:00:00.000Z`);
      const term =
        (await prisma.term.findFirst({
          where: { startsAt: { lte: anchorInstant }, endsAt: { gte: anchorInstant } },
          orderBy: { startsAt: "desc" },
        })) ?? (await prisma.term.findFirst({ orderBy: { startsAt: "desc" } }));
      if (term) {
        range = { termId: term.id, from: term.startsAt.toISOString(), toExclusive: new Date(term.endsAt.getTime() + 1).toISOString() };
        scope = { mode, anchorDate: term.startsAt.toISOString().slice(0, 10), ...range, label: `Term ${term.name}` };
      } else {
        const latest = latestDayOf(availableDates);
        const anchor = latest?.date ?? todayUtc;
        range = dayBounds(anchor);
        scope = { mode: "latest-day", anchorDate: anchor, ...range, label: `Latest scheduled day ${anchor} (UTC, no term found)`, fallbackUsed: "No term exists yet, so the latest scheduled day is shown instead." };
      }
    } else {
      const latest = latestDayOf(availableDates);
      const anchor = latest?.date ?? todayUtc;
      range = dayBounds(anchor);
      scope = { mode: "latest-day", anchorDate: anchor, ...range, label: `Latest scheduled day ${anchor} (UTC, memory backend has no terms)`, fallbackUsed: "Term scope needs Postgres terms; the latest scheduled day is shown instead." };
    }
  } else {
    const anchor = availableDates[availableDates.length - 1]?.date ?? todayUtc;
    scope = { mode: "all", anchorDate: anchor, label: "All scheduled events (entire stored dataset)" };
  }

  let events = await fetchScopedEvents(range, input);

  if (events.length === 0 && input.fallbackToLatestDay && mode !== "all" && mode !== "latest-day") {
    const latest = latestDayOf(availableDates);
    if (latest) {
      const fallbackRange = dayBounds(latest.date);
      const fallbackEvents = await fetchScopedEvents(fallbackRange, input);
      if (fallbackEvents.length > 0) {
        scope = {
          mode: "latest-day",
          anchorDate: latest.date,
          ...fallbackRange,
          label: `Latest scheduled day ${latest.date} (UTC, most events)`,
          fallbackUsed: `No events match the requested scope (${scope.label}). Showing the latest scheduled day instead. This is not calendar today.`,
        };
        events = fallbackEvents;
      }
    }
  }

  return { scope, events, total: events.length, availableDates };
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
    subjects: memorySubjects,
  };
}

export async function findOrCreateClassGroup(name: string): Promise<ClassGroup> {
  if (getStorageBackend() === "postgres") return findOrCreateClassGroupDb(name);
  return findOrCreateClassGroupMemory(name);
}

/* ------------------------------- Audit trail -------------------------------- */

export type NewAuditEntry = Omit<AuditEntry, "id" | "createdAt">;

function toAuditEntry(row: {
  id: string;
  actorType: string;
  actorName: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  summary: string;
  payload: Prisma.JsonValue;
  result: string | null;
  status: string;
  decidedBy: string | null;
  decidedAt: Date | null;
  createdAt: Date;
}): AuditEntry {
  return {
    id: row.id,
    actorType: row.actorType as AuditEntry["actorType"],
    actorName: row.actorName,
    action: row.action,
    entityType: row.entityType ?? undefined,
    entityId: row.entityId ?? undefined,
    summary: row.summary,
    payload: row.payload ?? undefined,
    result: row.result ?? undefined,
    status: row.status as AuditEntry["status"],
    decidedBy: row.decidedBy ?? undefined,
    decidedAt: row.decidedAt?.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function logActivity(data: NewAuditEntry): Promise<AuditEntry> {
  if (getStorageBackend() === "postgres") {
    const row = await prisma.auditLog.create({
      data: {
        actorType: data.actorType,
        actorName: data.actorName,
        action: data.action,
        entityType: data.entityType,
        entityId: data.entityId,
        summary: data.summary,
        payload: data.payload === undefined ? undefined : (data.payload as Prisma.InputJsonValue),
        result: data.result,
        status: data.status,
      },
    });
    return toAuditEntry(row);
  }
  const entry: AuditEntry = { ...data, id: `aud-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`, createdAt: new Date().toISOString() };
  memoryAudit.unshift(entry);
  return entry;
}

export async function listActivity(limit = 30): Promise<AuditEntry[]> {
  if (getStorageBackend() === "postgres") {
    const rows = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: Math.min(Math.max(limit, 1), 100) });
    return rows.map(toAuditEntry);
  }
  return [...memoryAudit].slice(0, limit);
}

export async function getActivityById(id: string): Promise<AuditEntry | null> {
  if (getStorageBackend() === "postgres") {
    const row = await prisma.auditLog.findUnique({ where: { id } });
    return row ? toAuditEntry(row) : null;
  }
  return memoryAudit.find((a) => a.id === id) ?? null;
}

export async function updateActivity(
  id: string,
  patch: Partial<Pick<AuditEntry, "status" | "result" | "entityType" | "entityId" | "decidedBy" | "decidedAt">>
): Promise<AuditEntry | null> {
  if (getStorageBackend() === "postgres") {
    try {
      const row = await prisma.auditLog.update({
        where: { id },
        data: {
          status: patch.status,
          result: patch.result,
          entityType: patch.entityType,
          entityId: patch.entityId,
          decidedBy: patch.decidedBy,
          decidedAt: patch.decidedAt ? new Date(patch.decidedAt) : undefined,
        },
      });
      return toAuditEntry(row);
    } catch {
      return null;
    }
  }
  const entry = memoryAudit.find((a) => a.id === id);
  if (!entry) return null;
  Object.assign(entry, patch);
  return entry;
}

/* --------------------------- Events: delete + reads -------------------------- */

export async function deleteEvent(id: string): Promise<boolean> {
  if (getStorageBackend() === "postgres") {
    try {
      await prisma.scheduleEvent.delete({ where: { id } });
      return true;
    } catch {
      return false;
    }
  }
  const index = memoryEvents.findIndex((e) => e.id === id);
  if (index === -1) return false;
  memoryEvents.splice(index, 1);
  return true;
}

export async function getEventsForClass(classGroupId: string): Promise<ScheduleEvent[]> {
  if (getStorageBackend() === "postgres") {
    const rows = await prisma.scheduleEvent.findMany({
      where: { classGroupId },
      include: eventInclude,
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    });
    return rows.map(toApiEvent);
  }
  return memoryEvents.filter((e) => e.classGroupId === classGroupId);
}

export async function getEventsForTeacher(teacherId: string): Promise<ScheduleEvent[]> {
  if (getStorageBackend() === "postgres") {
    const rows = await prisma.scheduleEvent.findMany({
      where: { teacherId },
      include: eventInclude,
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    });
    return rows.map(toApiEvent);
  }
  return memoryEvents.filter((e) => e.teacherId === teacherId);
}

/* ------------------------------ Catalog admin CRUD --------------------------- */

export class InUseError extends Error {}

function rethrowAsInUse(error: unknown, label: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
    throw new InUseError(`${label} is used by scheduled lessons and cannot be deleted.`);
  }
  throw error;
}

export class DuplicateTeacherError extends Error {}

/** Normalized comparison key for catalog names (trim, collapse spaces, lowercase). */
export function normalizeCatalogName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export async function createTeacher(input: { name: string; department: string; homeBlock: string; avatar?: string }): Promise<CatalogTeacher> {
  const normalized = normalizeCatalogName(input.name);
  if (getStorageBackend() === "postgres") {
    const existing = await prisma.teacher.findMany({ select: { id: true, name: true } });
    const clash = existing.find((t) => normalizeCatalogName(t.name) === normalized);
    if (clash) throw new DuplicateTeacherError(`A teacher named "${clash.name}" already exists.`);
    const t = await prisma.teacher.create({ data: input });
    return { id: t.id, name: t.name, department: t.department, homeBlock: t.homeBlock, avatar: t.avatar ?? undefined, calledOut: t.calledOut };
  }
  const clash = memoryTeachers.find((t) => normalizeCatalogName(t.name) === normalized);
  if (clash) throw new DuplicateTeacherError(`A teacher named "${clash.name}" already exists.`);
  const t: Teacher = { id: `t-${Date.now().toString(36)}`, name: input.name, department: input.department };
  memoryTeachers.push(t);
  return { ...t, homeBlock: input.homeBlock, avatar: input.avatar, calledOut: null };
}

export async function deleteTeacher(id: string): Promise<void> {
  if (getStorageBackend() === "postgres") {
    try {
      await prisma.teacher.delete({ where: { id } });
    } catch (error) {
      rethrowAsInUse(error, "This teacher");
    }
    return;
  }
  if (memoryEvents.some((e) => e.teacherId === id)) throw new InUseError("This teacher is used by scheduled lessons and cannot be deleted.");
  const index = memoryTeachers.findIndex((t) => t.id === id);
  if (index >= 0) memoryTeachers.splice(index, 1);
}

export async function createRoom(input: { name: string; block: string; capacity?: number }): Promise<Room> {
  if (getStorageBackend() === "postgres") {
    const r = await prisma.room.create({ data: input });
    return { id: r.id, name: r.name, block: r.block, capacity: r.capacity ?? undefined };
  }
  const r: Room = { id: `r-${Date.now().toString(36)}`, ...input };
  memoryRooms.push(r);
  return r;
}

export async function deleteRoom(id: string): Promise<void> {
  if (getStorageBackend() === "postgres") {
    try {
      await prisma.room.delete({ where: { id } });
    } catch (error) {
      rethrowAsInUse(error, "This room");
    }
    return;
  }
  if (memoryEvents.some((e) => e.roomId === id)) throw new InUseError("This room is used by scheduled lessons and cannot be deleted.");
  const index = memoryRooms.findIndex((r) => r.id === id);
  if (index >= 0) memoryRooms.splice(index, 1);
}

export async function createClassGroup(input: { name: string; level?: string }): Promise<ClassGroup> {
  if (getStorageBackend() === "postgres") {
    const g = await prisma.classGroup.create({ data: { name: input.name, level: input.level ?? null } });
    return { id: g.id, name: g.name, level: g.level ?? undefined };
  }
  const g: ClassGroup = { id: `c-${Date.now().toString(36)}`, name: input.name, level: input.level };
  memoryClassGroups.push(g);
  return g;
}

export async function deleteClassGroup(id: string): Promise<void> {
  if (getStorageBackend() === "postgres") {
    try {
      await prisma.classGroup.delete({ where: { id } });
    } catch (error) {
      rethrowAsInUse(error, "This class group");
    }
    return;
  }
  if (memoryEvents.some((e) => e.classGroupId === id)) throw new InUseError("This class group is used by scheduled lessons and cannot be deleted.");
  const index = memoryClassGroups.findIndex((g) => g.id === id);
  if (index >= 0) memoryClassGroups.splice(index, 1);
}

export async function createSubject(input: { name: string; code?: string }): Promise<Subject> {
  if (getStorageBackend() === "postgres") {
    const s = await prisma.subject.create({ data: { name: input.name, code: input.code ?? null } });
    return { id: s.id, name: s.name, code: s.code ?? undefined };
  }
  const s: Subject = { id: `s-${Date.now().toString(36)}`, name: input.name, code: input.code };
  memorySubjects.push(s);
  return s;
}

export async function deleteSubject(id: string): Promise<void> {
  if (getStorageBackend() === "postgres") {
    await prisma.subject.delete({ where: { id } }).catch(() => undefined);
    return;
  }
  const index = memorySubjects.findIndex((s) => s.id === id);
  if (index >= 0) memorySubjects.splice(index, 1);
}

/* ------------------------------ Solver inputs ------------------------------ */

export async function getTermConfig(): Promise<TermConfig> {
  if (getStorageBackend() === "postgres") {
    const term = await prisma.term.findFirst({
      orderBy: { startsAt: "desc" },
      select: { id: true, dayStartMinutes: true, dayEndMinutes: true, periodMinutes: true },
    });
    if (term) return term;
  }
  return { ...memoryTermConfig };
}

export async function updateTermConfig(input: TermConfig): Promise<TermConfig> {
  if (getStorageBackend() === "postgres") {
    const term = await prisma.term.findFirst({ orderBy: { startsAt: "desc" }, select: { id: true } });
    if (!term) throw new Error("No term exists yet. Run the database seed first.");
    const updated = await prisma.term.update({
      where: { id: term.id },
      data: {
        dayStartMinutes: input.dayStartMinutes,
        dayEndMinutes: input.dayEndMinutes,
        periodMinutes: input.periodMinutes,
      },
      select: { id: true, dayStartMinutes: true, dayEndMinutes: true, periodMinutes: true },
    });
    return updated;
  }
  Object.assign(memoryTermConfig, input);
  return { ...memoryTermConfig };
}

function toRequirementView(
  row: LessonRequirement,
  names: { subjectName?: string; teacherName?: string; className?: string }
): RequirementView {
  return { ...row, ...names };
}

export async function listRequirements(): Promise<RequirementView[]> {
  if (getStorageBackend() === "postgres") {
    const rows = await prisma.lessonRequirement.findMany({
      include: { subject: { select: { name: true } }, teacher: { select: { name: true } }, classGroup: { select: { name: true } } },
      orderBy: [{ classGroupId: "asc" }, { subjectId: "asc" }],
    });
    return rows.map((r) =>
      toRequirementView(
        {
          id: r.id,
          termId: r.termId,
          classGroupId: r.classGroupId,
          subjectId: r.subjectId ?? undefined,
          teacherId: r.teacherId ?? undefined,
          kind: r.kind.toLowerCase() as LessonRequirement["kind"],
          lessonsPerWeek: r.lessonsPerWeek,
          durationMinutes: r.durationMinutes,
        },
        { subjectName: r.subject?.name, teacherName: r.teacher?.name, className: r.classGroup.name }
      )
    );
  }
  return memoryRequirements.map((r) =>
    toRequirementView(r, {
      subjectName: memorySubjects.find((s) => s.id === r.subjectId)?.name,
      teacherName: memoryTeachers.find((t) => t.id === r.teacherId)?.name,
      className: memoryClassGroups.find((c) => c.id === r.classGroupId)?.name,
    })
  );
}

export async function createRequirement(
  input: Omit<LessonRequirement, "id" | "termId"> & { termId?: string }
): Promise<RequirementView> {
  if (getStorageBackend() === "postgres") {
    const termId = input.termId ?? (await getTermConfig()).termId;
    if (!termId) throw new Error("No term exists yet. Run the database seed first.");
    const row = await prisma.lessonRequirement.create({
      data: {
        termId,
        classGroupId: input.classGroupId,
        subjectId: input.subjectId ?? null,
        teacherId: input.teacherId ?? null,
        kind: input.kind.toUpperCase() as "TEACHING" | "EXAM" | "MEETING" | "OTHER",
        lessonsPerWeek: input.lessonsPerWeek,
        durationMinutes: input.durationMinutes,
      },
      include: { subject: { select: { name: true } }, teacher: { select: { name: true } }, classGroup: { select: { name: true } } },
    });
    return toRequirementView(
      {
        id: row.id,
        termId: row.termId,
        classGroupId: row.classGroupId,
        subjectId: row.subjectId ?? undefined,
        teacherId: row.teacherId ?? undefined,
        kind: row.kind.toLowerCase() as LessonRequirement["kind"],
        lessonsPerWeek: row.lessonsPerWeek,
        durationMinutes: row.durationMinutes,
      },
      { subjectName: row.subject?.name, teacherName: row.teacher?.name, className: row.classGroup.name }
    );
  }
  const created: LessonRequirement = {
    id: `req-${Date.now().toString(36)}`,
    termId: input.termId ?? "term-1",
    classGroupId: input.classGroupId,
    subjectId: input.subjectId,
    teacherId: input.teacherId,
    kind: input.kind,
    lessonsPerWeek: input.lessonsPerWeek,
    durationMinutes: input.durationMinutes,
  };
  memoryRequirements.push(created);
  return toRequirementView(created, {
    subjectName: memorySubjects.find((s) => s.id === created.subjectId)?.name,
    teacherName: memoryTeachers.find((t) => t.id === created.teacherId)?.name,
    className: memoryClassGroups.find((c) => c.id === created.classGroupId)?.name,
  });
}

export async function deleteRequirement(id: string): Promise<void> {
  if (getStorageBackend() === "postgres") {
    await prisma.lessonRequirement.delete({ where: { id } });
    return;
  }
  const index = memoryRequirements.findIndex((r) => r.id === id);
  if (index >= 0) memoryRequirements.splice(index, 1);
}

export async function listAvailability(): Promise<TeacherAvailability[]> {
  if (getStorageBackend() === "postgres") {
    return prisma.teacherAvailability.findMany({ orderBy: [{ teacherId: "asc" }, { weekday: "asc" }, { startMinute: "asc" }] });
  }
  return [...memoryAvailability];
}

export async function createAvailability(
  input: Omit<TeacherAvailability, "id">
): Promise<TeacherAvailability> {
  if (getStorageBackend() === "postgres") {
    return prisma.teacherAvailability.create({ data: input });
  }
  const created: TeacherAvailability = { id: `av-${Date.now().toString(36)}`, ...input };
  memoryAvailability.push(created);
  return created;
}

export async function deleteAvailability(id: string): Promise<void> {
  if (getStorageBackend() === "postgres") {
    await prisma.teacherAvailability.delete({ where: { id } });
    return;
  }
  const index = memoryAvailability.findIndex((a) => a.id === id);
  if (index >= 0) memoryAvailability.splice(index, 1);
}

/* ------------------------------ Batch creation ------------------------------ */

export type BatchCreateResult = { events: ScheduleEvent[] } | { clashes: Clash[] };

export async function createEventsBatch(inputs: EventInput[]): Promise<BatchCreateResult> {
  if (inputs.length === 0) return { events: [] };

  if (getStorageBackend() === "postgres") {
    const accepted: ScheduleEvent[] = [];
    const allClashes: Clash[] = [];
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      allClashes.push(...(await findClashesDb(input)));
      allClashes.push(...findClashes(input, accepted));
      accepted.push({ ...input, id: `batch-${i}`, status: "confirmed" });
    }
    if (allClashes.length > 0) return { clashes: allClashes };

    const termId = await resolveTermId(new Date(inputs[0].start), new Date(inputs[0].end));
    try {
      const created = await prisma.$transaction(async (tx) => {
        const results: ScheduleEvent[] = [];
        for (const input of inputs) {
          let subjectId: string | undefined;
          if (input.subject) {
            const subject =
              (await tx.subject.findFirst({ where: { name: input.subject } })) ??
              (await tx.subject.create({ data: { name: input.subject } }));
            subjectId = subject.id;
          }
          const row = await tx.scheduleEvent.create({
            data: {
              termId,
              kind: KIND_TO_DB[input.kind],
              status: STATUS_TO_DB.confirmed,
              title: input.title,
              subjectId,
              teacherId: input.teacherId,
              roomId: input.roomId,
              classGroupId: input.classGroupId,
              startsAt: new Date(input.start),
              endsAt: new Date(input.end),
            },
            include: eventInclude,
          });
          results.push(toApiEvent(row));
        }
        return results;
      });
      return { events: created };
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/no_teacher_overlap|no_room_overlap|conflicting key value/i.test(message)) {
        const clashes: Clash[] = [];
        for (const input of inputs) clashes.push(...(await findClashesDb(input)));
        return { clashes: clashes.length ? clashes : [{ resource: "teacher", eventId: inputs[0].teacherId, message: "A database overlap constraint rejected the batch." }] };
      }
      throw error;
    }
  }

  const snapshotLength = memoryEvents.length;
  const created: ScheduleEvent[] = [];
  for (const input of inputs) {
    const result = createEventMemory(input);
    if ("clashes" in result) {
      memoryEvents.length = snapshotLength;
      return { clashes: result.clashes };
    }
    created.push(result.event);
  }
  return { events: created };
}

/* ------------------------------- Agent supervision --------------------------- */

/** Honest reliability numbers computed from the audit trail (never estimated). */
export async function getAgentStats(): Promise<AgentStats> {
  type Row = { actorName: string; actorType: string; executed: number; failed: number; rejected: number; proposed: number };
  const byActorMap = new Map<string, Row>();
  const bump = (actorName: string, actorType: string, status: string) => {
    const key = `${actorType}|${actorName}`;
    const row = byActorMap.get(key) ?? { actorName, actorType, executed: 0, failed: 0, rejected: 0, proposed: 0 };
    if (status === "EXECUTED") row.executed++;
    else if (status === "FAILED") row.failed++;
    else if (status === "REJECTED") row.rejected++;
    else row.proposed++;
    byActorMap.set(key, row);
  };

  if (getStorageBackend() === "postgres") {
    const grouped = await prisma.auditLog.groupBy({ by: ["actorName", "actorType", "status"], _count: { _all: true } });
    for (const g of grouped) {
      for (let i = 0; i < g._count._all; i++) bump(g.actorName, g.actorType, g.status);
    }
  } else {
    for (const entry of memoryAudit) bump(entry.actorName, entry.actorType, entry.status);
  }

  const rate = (executed: number, failed: number) =>
    executed + failed > 0 ? Math.round((executed / (executed + failed)) * 1000) / 10 : null;

  const agentRows = [...byActorMap.values()].filter((r) => r.actorType === "AGENT");
  const totals = agentRows.reduce(
    (acc, r) => ({
      executed: acc.executed + r.executed,
      failed: acc.failed + r.failed,
      rejected: acc.rejected + r.rejected,
      proposed: acc.proposed + r.proposed,
    }),
    { executed: 0, failed: 0, rejected: 0, proposed: 0 }
  );

  return {
    totals: { ...totals, successRate: rate(totals.executed, totals.failed) },
    byActor: agentRows
      .map((r) => ({
        actorName: r.actorName,
        actorType: "AGENT" as const,
        executed: r.executed,
        failed: r.failed,
        rejected: r.rejected,
        proposed: r.proposed,
        successRate: rate(r.executed, r.failed),
      }))
      .sort((a, b) => b.executed + b.failed - (a.executed + a.failed)),
  };
}
