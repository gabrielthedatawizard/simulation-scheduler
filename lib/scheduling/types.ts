/** Core scheduling domain types — shared by the UI, the API routes and (later) the Python solver service. */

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
}

export interface ClassGroup {
  id: string;
  /** e.g. "Form 3A" */
  name: string;
  level?: string;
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
}

export type ClashResource = "teacher" | "room" | "classGroup";

export interface Clash {
  resource: ClashResource;
  /** The existing event that conflicts. */
  eventId: string;
  message: string;
}
