import type { AuditEntry, ClassGroup, Room, ScheduleEvent, Subject, Teacher } from "./types";

/**
 * Demo data layer (Phase 1).
 *
 * The persistent model lives in `prisma/schema.prisma` (Postgres). Until a
 * DATABASE_URL is configured, the API serves this in-memory store so the
 * deployed demo works end-to-end. POSTs mutate memory only and reset on
 * redeploy. Swap these functions for Prisma queries once Postgres is wired.
 */

export const teachers: Teacher[] = [
  { id: "t-maths-1", name: "Amara Njoroge", department: "Mathematics" },
  { id: "t-eng-1", name: "David Mushi", department: "English" },
  { id: "t-bio-1", name: "Neema Lyimo", department: "Biology" },
  { id: "t-hist-1", name: "Joseph Kangeta", department: "History" },
];

export const rooms: Room[] = [
  { id: "r-main-12", name: "Main Block B12", block: "Main Block", capacity: 40 },
  { id: "r-sci-1", name: "Science Lab 1", block: "Science Block", capacity: 30 },
  { id: "r-main-20", name: "Main Block B20", block: "Main Block", capacity: 35 },
  { id: "r-hall", name: "Main Hall", block: "Main Block", capacity: 300 },
];

export const subjects: Subject[] = [
  { id: "s-maths", name: "Mathematics", code: "MATH" },
  { id: "s-english", name: "English", code: "ENGL" },
  { id: "s-biology", name: "Biology", code: "BIOL" },
  { id: "s-chemistry", name: "Chemistry", code: "CHEM" },
  { id: "s-physics", name: "Physics", code: "PHYS" },
  { id: "s-history", name: "History", code: "HIST" },
  { id: "s-geography", name: "Geography", code: "GEOG" },
  { id: "s-kiswahili", name: "Kiswahili", code: "KISW" },
  { id: "s-literature", name: "Literature", code: "LIT" },
  { id: "s-ict", name: "ICT", code: "ICT" },
  { id: "s-art", name: "Art & Design", code: "ART" },
  { id: "s-pe", name: "Physical Education", code: "PE" },
];

/** In-memory audit trail used only when DATABASE_URL is not configured. */
export const auditEntries: AuditEntry[] = [];

export const classGroups: ClassGroup[] = [
  { id: "c-form3a", name: "Form 3A", level: "Form 3" },
  { id: "c-form4b", name: "Form 4B", level: "Form 4" },
  { id: "c-form2c", name: "Form 2C", level: "Form 2" },
];

/** Seed week: Monday 5 Oct 2026 (mirrors the Panelo board's demo day). */
export const events: ScheduleEvent[] = [
  {
    id: "evt-1",
    kind: "teaching",
    title: "Form 3A Mathematics",
    subject: "Mathematics",
    teacherId: "t-maths-1",
    roomId: "r-main-12",
    classGroupId: "c-form3a",
    start: "2026-10-05T08:00:00.000Z",
    end: "2026-10-05T09:30:00.000Z",
    status: "completed",
  },
  {
    id: "evt-2",
    kind: "exam",
    title: "Form 4B Biology Paper 1",
    subject: "Biology",
    teacherId: "t-bio-1",
    roomId: "r-hall",
    classGroupId: "c-form4b",
    start: "2026-10-05T09:00:00.000Z",
    end: "2026-10-05T11:00:00.000Z",
    status: "in-progress",
  },
  {
    id: "evt-3",
    kind: "teaching",
    title: "Form 2C English",
    subject: "English",
    teacherId: "t-eng-1",
    roomId: "r-main-20",
    classGroupId: "c-form2c",
    start: "2026-10-05T10:00:00.000Z",
    end: "2026-10-05T11:30:00.000Z",
    status: "confirmed",
  },
];
