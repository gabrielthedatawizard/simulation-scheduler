/** Core scheduling domain types, shared by the UI, the API routes and (later) the Python solver service. */

export type EventKind = "teaching" | "exam" | "meeting" | "other";

export type EventStatus = "confirmed" | "in-progress" | "completed" | "missed" | "at-risk";

export interface Teacher {
  id: string;
  name: string;
  /** Department or main subject, e.g. "Mathematics". */
  department: string;
}

export interface Room {
  id: string;
  name: string;
  /** Building / block, e.g. "Science Block". */
  block: string;
  capacity?: number;
  roomType?: string;
}

export interface ClassGroup {
  id: string;
  /** e.g. "Form 3A" */
  name: string;
  level?: string;
  size?: number;
}

export interface Subject {
  id: string;
  name: string;
  code?: string;
}

export interface LessonRequirement {
  id: string;
  termId: string;
  classGroupId: string;
  subjectId?: string;
  teacherId?: string;
  kind: EventKind;
  lessonsPerWeek: number;
  durationMinutes: number;
}

export interface RequirementView extends LessonRequirement {
  subjectName?: string;
  teacherName?: string;
  className?: string;
}

export interface TeacherAvailability {
  id: string;
  teacherId: string;
  /** 0 Monday to 6 Sunday. */
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface TermConfig {
  termId?: string;
  dayStartMinutes: number;
  dayEndMinutes: number;
  periodMinutes: number;
}

/** Full catalog payload served by GET /api/catalog. */
export interface Catalog {
  teachers: CatalogTeacher[];
  rooms: Room[];
  classGroups: ClassGroup[];
  subjects: Subject[];
}

export type ActorType = "HUMAN" | "AGENT";

export interface AgentActorStats {
  actorName: string;
  actorType: ActorType;
  executed: number;
  failed: number;
  rejected: number;
  proposed: number;
  /** Executed share of completed (executed + failed) actions, 0 to 100, or null when nothing completed yet. */
  successRate: number | null;
}

export interface AgentStats {
  totals: { executed: number; failed: number; rejected: number; proposed: number; successRate: number | null };
  byActor: AgentActorStats[];
}

export type AuditStatusValue = "PROPOSED" | "APPROVED" | "REJECTED" | "EXECUTED" | "FAILED";

/** One row of the activity trail shown in the Cion AI panel. */
export interface AuditEntry {
  id: string;
  actorType: ActorType;
  actorName: string;
  action: string;
  entityType?: string;
  entityId?: string;
  summary: string;
  payload?: unknown;
  result?: string;
  status: AuditStatusValue;
  decidedBy?: string;
  decidedAt?: string;
  createdAt: string;
}

/** Teacher as returned by the catalog API, including board fields. */
export interface CatalogTeacher extends Teacher {
  homeBlock: string;
  avatar?: string;
  calledOut?: string | null;
}

/** One scheduled lesson, exam paper, meeting or other calendar item. */
export interface ScheduleEvent {
  id: string;
  kind: EventKind;
  title: string;
  subject?: string;
  teacherId: string;
  roomId: string;
  classGroupId: string;
  /** ISO 8601 */
  start: string;
  /** ISO 8601 */
  end: string;
  status: EventStatus;
  note?: string;
}

/**
 * Scope for schedule retrieval and analysis.
 * Dates are YYYY-MM-DD calendar dates interpreted in UTC, matching how
 * event timestamps are stored. `from`/`to` accept ISO datetimes or dates.
 */
export interface ScheduleScopeInput {
  mode?: "today" | "date" | "week" | "range" | "term" | "latest-day" | "all";
  date?: string;
  from?: string;
  to?: string;
  teacherId?: string;
  classGroupId?: string;
  roomId?: string;
  subject?: string;
  kind?: EventKind;
  limit?: number;
}

export interface ResolvedScheduleScope {
  mode: string;
  anchorDate: string;
  from?: string;
  toExclusive?: string;
  label: string;
  fallbackUsed?: string;
}

export interface ScheduleQueryResult {
  scope: ResolvedScheduleScope;
  events: ScheduleEvent[];
  total: number;
  availableDates: { date: string; count: number }[];
}

export type ClashResource = "teacher" | "room" | "classGroup";

export interface Clash {
  resource: ClashResource;
  /** The existing event that conflicts. */
  eventId: string;
  message: string;
}
