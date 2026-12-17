import { z } from "zod";
import {
  createEvent,
  createTeacher,
  deleteEvent,
  findEventClashes,
  getActivityById,
  getCatalog,
  listEvents,
  logActivity,
  updateActivity,
} from "./repository";
import { eventInputSchema } from "./validation";
import type { AuditEntry, ScheduleEvent } from "./types";

/**
 * Cion AI agent layer.
 *
 * Cion is an agent, not a bot with direct database access. It can:
 *  - run read-only tools (summarize, clash scan) immediately, and
 *  - propose state-changing actions (create/delete a scheduled event).
 *
 * Proposals are recorded in the audit log as PROPOSED and execute only
 * after a human approves them in the dashboard panel. Execution goes
 * through the same repository and clash rules as manual edits, and the
 * database exclusion constraints backstop both paths. Every step is
 * written to the audit trail with actor, summary, and result.
 */

export const AGENT_NAME = "Cion AI";

export const agentActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("CREATE_EVENT"), event: eventInputSchema }),
  z.object({ type: z.literal("DELETE_EVENT"), eventId: z.string().min(1) }),
  z.object({
    type: z.literal("CREATE_TEACHER"),
    teacher: z.object({
      name: z.string().trim().min(1).max(120),
      department: z.string().trim().min(1).max(120),
      homeBlock: z.string().trim().min(1).max(120).default("Main Block"),
    }),
  }),
]);

export type AgentAction = z.infer<typeof agentActionSchema>;

export const agentToolSchema = z.enum(["summarize-today", "find-clashes"]);
export type AgentTool = z.infer<typeof agentToolSchema>;

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

function describeCreate(eventTitle: string, subject: string | undefined, start: string, end: string): string {
  return `Create "${eventTitle}"${subject ? ` (${subject})` : ""} on ${start.slice(0, 10)} ${fmtTime(start)} to ${fmtTime(end)} UTC`;
}

export async function proposeAction(action: AgentAction, actorName: string = AGENT_NAME): Promise<AuditEntry> {
  let summary: string;
  let clashNote = "";

  if (action.type === "CREATE_EVENT") {
    summary = describeCreate(action.event.title, action.event.subject, action.event.start, action.event.end);
    const clashes = await findEventClashes(action.event);
    if (clashes.length > 0) {
      clashNote = ` Warning: ${clashes.map((c) => c.message).join("; ")}.`;
    }
  } else if (action.type === "CREATE_TEACHER") {
    summary = `Register teacher "${action.teacher.name}" for ${action.teacher.department} (${action.teacher.homeBlock})`;
  } else {
    const events = await listEvents();
    const target = events.find((e) => e.id === action.eventId);
    summary = target
      ? `Delete "${target.title}" (${target.id})`
      : `Delete event ${action.eventId} (not found in current schedule)`;
  }

  return logActivity({
    actorType: "AGENT",
    actorName,
    action: action.type,
    entityType: action.type === "CREATE_TEACHER" ? "Teacher" : "ScheduleEvent",
    summary: summary + clashNote,
    payload: action,
    status: "PROPOSED",
  });
}

export class ProposalError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

export async function decideProposal(
  id: string,
  decision: "approve" | "reject",
  decidedBy = "Coordinator (dashboard)"
): Promise<AuditEntry> {
  const entry = await getActivityById(id);
  if (!entry) throw new ProposalError("Activity entry not found.", 404);
  if (entry.status !== "PROPOSED") throw new ProposalError(`This proposal is already ${entry.status.toLowerCase()}.`, 409);

  const now = new Date().toISOString();

  if (decision === "reject") {
    const updated = await updateActivity(id, { status: "REJECTED", decidedBy, decidedAt: now, result: "Rejected by human reviewer." });
    if (!updated) throw new ProposalError("Activity entry not found.", 404);
    return updated;
  }

  const payload = agentActionSchema.safeParse(entry.payload);
  if (!payload.success) {
    const updated = await updateActivity(id, { status: "FAILED", decidedBy, decidedAt: now, result: "Stored proposal payload is invalid." });
    if (!updated) throw new ProposalError("Activity entry not found.", 404);
    return updated;
  }

  const action = payload.data;
  if (action.type === "CREATE_EVENT") {
    const result = await createEvent(action.event);
    if ("clashes" in result) {
      const updated = await updateActivity(id, {
        status: "FAILED",
        decidedBy,
        decidedAt: now,
        result: `Clash check failed: ${result.clashes.map((c) => c.message).join("; ")}`,
      });
      if (!updated) throw new ProposalError("Activity entry not found.", 404);
      return updated;
    }
    const updated = await updateActivity(id, {
      status: "EXECUTED",
      decidedBy,
      decidedAt: now,
      entityId: result.event.id,
      result: `Created "${result.event.title}".`,
    });
    if (!updated) throw new ProposalError("Activity entry not found.", 404);
    return updated;
  }

  if (action.type === "CREATE_TEACHER") {
    const teacher = await createTeacher(action.teacher);
    const updated = await updateActivity(id, {
      status: "EXECUTED",
      decidedBy,
      decidedAt: now,
      entityType: "Teacher",
      entityId: teacher.id,
      result: `Registered ${teacher.name} (${teacher.department}).`,
    });
    if (!updated) throw new ProposalError("Activity entry not found.", 404);
    return updated;
  }

  const before = (await listEvents()).find((e) => e.id === action.eventId);
  const deleted = await deleteEvent(action.eventId);
  const updated = await updateActivity(id, {
    status: deleted ? "EXECUTED" : "FAILED",
    decidedBy,
    decidedAt: now,
    entityId: action.eventId,
    result: deleted
      ? `Deleted ${before ? `"${before.title}"` : "the event"}.`
      : "That event no longer exists.",
  });
  if (!updated) throw new ProposalError("Activity entry not found.", 404);
  return updated;
}

/* --------------------------------- Read tools -------------------------------- */

export interface ToolResult {
  tool: AgentTool;
  text: string;
  data: Record<string, unknown>;
}

function eventLine(event: ScheduleEvent): string {
  return `${event.title} (${fmtTime(event.start)} to ${fmtTime(event.end)} UTC, ${event.status})`;
}

export async function runTool(tool: AgentTool): Promise<ToolResult> {
  const events = await listEvents();
  const catalog = await getCatalog();
  const teacherName = (id: string) => catalog.teachers.find((t) => t.id === id)?.name ?? id;
  const roomName = (id: string) => catalog.rooms.find((r) => r.id === id)?.name ?? id;
  const className = (id: string) => catalog.classGroups.find((c) => c.id === id)?.name ?? id;

  if (tool === "summarize-today") {
    const exams = events.filter((e) => e.kind === "exam");
    const problems = events.filter((e) => e.status === "missed" || e.status === "at-risk");
    const inProgress = events.filter((e) => e.status === "in-progress");
    const text = [
      `${events.length} scheduled items for the seeded day.`,
      `${exams.length} exam(s): ${exams.map(eventLine).join("; ") || "none"}.`,
      `${inProgress.length} in progress now.`,
      `${problems.length} need attention: ${problems.map((e) => `${eventLine(e)} with ${teacherName(e.teacherId)}`).join("; ") || "none"}.`,
    ].join(" ");
    return {
      tool,
      text,
      data: { total: events.length, exams: exams.length, inProgress: inProgress.length, problems: problems.length },
    };
  }

  const clashes: string[] = [];
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      if (new Date(b.start).getTime() >= new Date(a.end).getTime()) break;
      if (a.teacherId === b.teacherId) clashes.push(`Teacher ${teacherName(a.teacherId)} double-booked: "${a.title}" overlaps "${b.title}".`);
      if (a.roomId === b.roomId) clashes.push(`Room ${roomName(a.roomId)} double-booked: "${a.title}" overlaps "${b.title}".`);
      if (a.classGroupId === b.classGroupId) clashes.push(`Class ${className(a.classGroupId)} double-booked: "${a.title}" overlaps "${b.title}".`);
    }
  }
  const shown = clashes.slice(0, 20);
  const text =
    clashes.length === 0
      ? "No overlaps found in the current schedule."
      : `${clashes.length} overlap(s) found. ${shown.join(" ")}${clashes.length > shown.length ? ` And ${clashes.length - shown.length} more.` : ""}`;
  return { tool, text, data: { clashCount: clashes.length, clashes: shown } };
}

/** Run a read-only tool and record the run in the audit trail. */
export async function runToolAudited(
  tool: AgentTool,
  actorName: string = AGENT_NAME
): Promise<{ result: ToolResult; activity: AuditEntry }> {
  const result = await runTool(tool);
  const activity = await logActivity({
    actorType: "AGENT",
    actorName,
    action: tool === "summarize-today" ? "RUN_TOOL_SUMMARIZE" : "RUN_TOOL_CLASH_SCAN",
    summary: tool === "summarize-today" ? "Summarized today's schedule" : "Scanned the schedule for overlaps",
    result: result.text,
    status: "EXECUTED",
  });
  return { result, activity };
}
