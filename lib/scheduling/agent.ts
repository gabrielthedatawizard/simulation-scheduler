import { z } from "zod";
import {
  createEvent,
  createEventsBatch,
  createTeacher,
  deleteEvent,
  deleteTeacher,
  DuplicateTeacherError,
  findEventClashes,
  getActivityById,
  getCatalog,
  InUseError,
  listEvents,
  logActivity,
  normalizeCatalogName,
  updateActivity,
} from "./repository";
import { eventInputSchema } from "./validation";
import { analyzeSchedule } from "./analytics";
import { querySchedule } from "./repository";
import type { AuditEntry, ResolvedScheduleScope, ScheduleEvent, ScheduleScopeInput } from "./types";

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
  z.object({ type: z.literal("DELETE_TEACHER"), teacherId: z.string().min(1) }),
  z.object({ type: z.literal("CREATE_EVENTS"), events: z.array(eventInputSchema).min(1).max(200) }),
]);

export type AgentAction = z.infer<typeof agentActionSchema>;

export const agentToolSchema = z.enum(["summarize-today", "find-clashes", "find-duplicates", "get-schedule", "analyze-schedule"]);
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
  } else if (action.type === "CREATE_EVENTS") {
    const dates = action.events.map((e) => e.start.slice(0, 10)).sort();
    summary = `Create ${action.events.length} lessons from ${dates[0]} to ${dates[dates.length - 1]}`;
    const warnings: string[] = [];
    for (const event of action.events) {
      for (const clash of await findEventClashes(event)) {
        if (warnings.length < 3) warnings.push(clash.message);
      }
    }
    if (warnings.length > 0) clashNote = ` Warning: ${warnings.join("; ")}.`;
  } else if (action.type === "CREATE_TEACHER") {
    summary = `Register teacher "${action.teacher.name}" for ${action.teacher.department} (${action.teacher.homeBlock})`;
    const catalog = await getCatalog();
    const dup = catalog.teachers.find((t) => normalizeCatalogName(t.name) === normalizeCatalogName(action.teacher.name));
    if (dup) clashNote = ` Warning: a teacher named "${dup.name}" already exists.`;
  } else if (action.type === "DELETE_TEACHER") {
    const catalog = await getCatalog();
    const target = catalog.teachers.find((t) => t.id === action.teacherId);
    summary = target ? `Delete teacher "${target.name}"` : `Delete teacher ${action.teacherId} (not found in catalog)`;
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
    entityType: action.type === "CREATE_TEACHER" || action.type === "DELETE_TEACHER" ? "Teacher" : "ScheduleEvent",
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
  if (action.type === "CREATE_EVENTS") {
    const result = await createEventsBatch(action.events);
    if ("clashes" in result) {
      const updated = await updateActivity(id, {
        status: "FAILED",
        decidedBy,
        decidedAt: now,
        result: `Batch clash check failed: ${result.clashes.slice(0, 5).map((c) => c.message).join("; ")}`,
      });
      if (!updated) throw new ProposalError("Activity entry not found.", 404);
      return updated;
    }
    const present = new Set((await listEvents()).map((e) => e.id));
    const allPresent = result.events.every((e) => present.has(e.id));
    const updated = await updateActivity(id, {
      status: allPresent ? "EXECUTED" : "FAILED",
      decidedBy,
      decidedAt: now,
      entityId: result.events[0]?.id,
      result: allPresent
        ? `Created ${result.events.length} lessons. Verified: all present in the schedule.`
        : `Execution reported success but verification failed: not all ${result.events.length} lessons are present in the schedule.`,
    });
    if (!updated) throw new ProposalError("Activity entry not found.", 404);
    return updated;
  }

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
    const verified = (await listEvents()).some((e) => e.id === result.event.id);
    const updated = await updateActivity(id, {
      status: verified ? "EXECUTED" : "FAILED",
      decidedBy,
      decidedAt: now,
      entityId: result.event.id,
      result: verified
        ? `Created "${result.event.title}". Verified: present in the schedule.`
        : `Execution reported success but verification failed: "${result.event.title}" is not in the schedule.`,
    });
    if (!updated) throw new ProposalError("Activity entry not found.", 404);
    return updated;
  }

  if (action.type === "CREATE_TEACHER") {
    try {
      const teacher = await createTeacher(action.teacher);
      const verified = (await getCatalog()).teachers.some((t) => t.id === teacher.id);
      const updated = await updateActivity(id, {
        status: verified ? "EXECUTED" : "FAILED",
        decidedBy,
        decidedAt: now,
        entityType: "Teacher",
        entityId: teacher.id,
        result: verified
          ? `Registered ${teacher.name} (${teacher.department}). Verified: listed in the catalog.`
          : `Execution reported success but verification failed: ${teacher.name} is not in the catalog.`,
      });
      if (!updated) throw new ProposalError("Activity entry not found.", 404);
      return updated;
    } catch (error) {
      if (error instanceof DuplicateTeacherError) {
        const updated = await updateActivity(id, {
          status: "FAILED",
          decidedBy,
          decidedAt: now,
          entityType: "Teacher",
          result: `Duplicate teacher not created: ${error.message}`,
        });
        if (!updated) throw new ProposalError("Activity entry not found.", 404);
        return updated;
      }
      throw error;
    }
  }

  if (action.type === "DELETE_TEACHER") {
    const before = (await getCatalog()).teachers.find((t) => t.id === action.teacherId);
    try {
      await deleteTeacher(action.teacherId);
    } catch (error) {
      const updated = await updateActivity(id, {
        status: "FAILED",
        decidedBy,
        decidedAt: now,
        entityType: "Teacher",
        entityId: action.teacherId,
        result: error instanceof InUseError ? error.message : "The teacher could not be deleted.",
      });
      if (!updated) throw new ProposalError("Activity entry not found.", 404);
      return updated;
    }
    const verified = !(await getCatalog()).teachers.some((t) => t.id === action.teacherId);
    const updated = await updateActivity(id, {
      status: verified ? "EXECUTED" : "FAILED",
      decidedBy,
      decidedAt: now,
      entityType: "Teacher",
      entityId: action.teacherId,
      result: verified
        ? `Deleted teacher ${before ? `"${before.name}"` : ""}. Verified: no longer in the catalog.`
        : "Execution reported success but verification failed: the teacher is still in the catalog.",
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

export interface AgentToolOptions extends ScheduleScopeInput {
  fallbackToLatestDay?: boolean;
}

const scopeLine = (scope: ResolvedScheduleScope) =>
  `Scope: ${scope.label}.${scope.fallbackUsed ? ` ${scope.fallbackUsed}` : ""}`;

export async function runTool(tool: AgentTool, options: AgentToolOptions = {}): Promise<ToolResult> {
  const catalog = await getCatalog();
  const teacherName = (id: string) => catalog.teachers.find((t) => t.id === id)?.name ?? id;
  const roomName = (id: string) => catalog.rooms.find((r) => r.id === id)?.name ?? id;
  const className = (id: string) => catalog.classGroups.find((c) => c.id === id)?.name ?? id;

  if (tool === "get-schedule") {
    const queried = await querySchedule(options);
    const limit = options.limit ?? 50;
    const shown = queried.events.slice(0, limit);
    const lines = shown.map(
      (e) =>
        `#${e.id} ${e.title} | ${e.start.slice(0, 10)} ${fmtTime(e.start)}-${fmtTime(e.end)} UTC | ${e.subject ?? "no subject"} | ${teacherName(e.teacherId)} (${e.teacherId}) | ${roomName(e.roomId)} (${e.roomId}) | ${className(e.classGroupId)} (${e.classGroupId}) | ${e.kind}/${e.status}`
    );
    const text = [
      scopeLine(queried.scope),
      `${queried.total} event(s) matched${queried.events.length > shown.length ? `, showing first ${shown.length}` : ""}.`,
      queried.availableDates.length > 1
        ? `Available scheduled dates: ${queried.availableDates.map((d) => `${d.date} (${d.count})`).join(", ")}.`
        : "",
      ...lines,
    ]
      .filter(Boolean)
      .join("\n");
    return {
      tool,
      text,
      data: { scope: queried.scope, total: queried.total, events: shown, availableDates: queried.availableDates },
    };
  }

  if (tool === "analyze-schedule") {
    const hasExplicitScope = !!(options.mode || options.date || options.from || options.to);
    const queried = await querySchedule(
      hasExplicitScope ? options : { ...options, mode: "week", fallbackToLatestDay: true }
    );
    const analysis = analyzeSchedule(queried.events, catalog);
    const conflictLines = analysis.conflicts
      .slice(0, 10)
      .map((c) => `${c.resource === "classGroup" ? "Class" : c.resource} ${c.resourceName} on ${c.date}: "${c.titles[0]}" overlaps "${c.titles[1]}" (${c.overlapMinutes} min)`);
    const workloadLines = analysis.teacherWorkload
      .slice(0, 8)
      .map((t) => `${t.name}: ${t.hours}h, ${t.events} event(s) (${t.exams} exam), ${t.gapCount} gap(s) totaling ${Math.round(t.gapMinutes / 60 * 10) / 10}h`);
    const classLines = analysis.classWorkload
      .slice(0, 5)
      .map((c) => `${c.name}: ${c.hours}h, ${c.events} event(s), ${c.exams} exam(s)`);
    const gapLines = analysis.teacherGaps
      .slice(0, 5)
      .map((g) => `${g.ownerName} on ${g.date}: ${g.gapMinutes} min between "${g.afterTitle}" and "${g.beforeTitle}"${g.roomChange ? " (room change)" : ""}`);
    const roomLines = analysis.roomUtilization
      .slice(0, 5)
      .map((r) => `${r.name} (${r.block}): ${r.events} event(s), ${r.utilizationPercent}% of ${analysis.distinctDates.length} day(s) at 12h`);
    const unusedRooms = analysis.roomUtilization.filter((r) => r.minutes === 0);
    const subjectLines = analysis.subjectDistribution.slice(0, 8).map((s) => `${s.subject}: ${s.events} event(s), ${Math.round((s.minutes / 60) * 10) / 10}h, ${s.sharePercent}%`);
    const violationLines = analysis.violations
      .slice(0, 10)
      .map((v) => `[${v.severity}] ${v.message}`);
    const text = [
      scopeLine(queried.scope),
      `${analysis.totalEvents} event(s), ${Math.round((analysis.totalMinutes / 60) * 10) / 10} scheduled hours across ${analysis.distinctDates.length} date(s).`,
      `Conflicts: ${analysis.conflicts.length} overlap(s).`,
      ...conflictLines,
      "Teacher workload:",
      ...(workloadLines.length ? workloadLines : ["none"]),
      "Class workload:",
      ...(classLines.length ? classLines : ["none"]),
      "Largest teacher gaps:",
      ...(gapLines.length ? gapLines : ["none"]),
      "Room utilization (top used):",
      ...(roomLines.length ? roomLines : ["none"]),
      unusedRooms.length ? `Unused rooms: ${unusedRooms.map((r) => r.name).join(", ")}.` : "Unused rooms: none.",
      "Subject distribution:",
      ...(subjectLines.length ? subjectLines : ["none"]),
      "Violations:",
      ...(violationLines.length ? violationLines : ["none"]),
      "Recommendations:",
      ...analysis.recommendations.map((r, i) => `${i + 1}. ${r}`),
    ].join("\n");
    return {
      tool,
      text,
      data: { scope: queried.scope, analysis },
    };
  }

  if (tool === "summarize-today") {
    const explicit = !!(options.date || options.from || options.to || options.mode);
    const queried = await querySchedule({
      ...options,
      mode: options.mode ?? "today",
      fallbackToLatestDay: !explicit,
    });
    const scoped = queried.events;
    const exams = scoped.filter((e) => e.kind === "exam");
    const problems = scoped.filter((e) => e.status === "missed" || e.status === "at-risk");
    const inProgress = scoped.filter((e) => e.status === "in-progress");
    const datesNote =
      queried.availableDates.length > 0
        ? `Available scheduled dates: ${queried.availableDates.map((d) => `${d.date} (${d.count})`).join(", ")}.`
        : "No scheduled dates exist in the dataset.";
    const text = [
      scopeLine(queried.scope),
      `${scoped.length} scheduled item(s) in this scope.`,
      `${exams.length} exam(s): ${exams.map(eventLine).join("; ") || "none"}.`,
      `${inProgress.length} in progress.`,
      `${problems.length} need attention: ${problems.map((e) => `${eventLine(e)} with ${teacherName(e.teacherId)}`).join("; ") || "none"}.`,
      datesNote,
    ].join("\n");
    return {
      tool,
      text,
      data: {
        scope: queried.scope,
        total: scoped.length,
        exams: exams.length,
        inProgress: inProgress.length,
        problems: problems.length,
        availableDates: queried.availableDates,
      },
    };
  }

  if (tool === "find-duplicates") {
    const groups: { label: string; names: string[]; ids: string[] }[] = [];
    const scan = (label: string, items: { id: string; name: string }[]) => {
      const byKey = new Map<string, { id: string; name: string }[]>();
      for (const item of items) {
        const key = normalizeCatalogName(item.name);
        const list = byKey.get(key) ?? [];
        list.push(item);
        byKey.set(key, list);
      }
      for (const [key, list] of byKey) {
        if (list.length > 1) {
          groups.push({
            label: `${label} "${key}"`,
            names: list.map((i) => i.name),
            ids: list.map((i) => i.id),
          });
        }
      }
    };
    scan("Teacher", catalog.teachers);
    scan("Room", catalog.rooms);
    scan("Class", catalog.classGroups);
    scan("Subject", catalog.subjects);
    const text =
      groups.length === 0
        ? "No duplicate catalog names found among teachers, rooms, classes, or subjects."
        : `${groups.length} duplicate group(s): ${groups
            .map((g) => `${g.label} x${g.names.length} (ids: ${g.ids.join(", ")})`)
            .join("; ")}. For teachers, propose deleting the extras beyond the first id listed.`;
    return { tool, text, data: { duplicateGroups: groups.length, groups } };
  }

  // find-clashes: pairwise overlaps inside the scoped set.
  const queried = await querySchedule({ ...options, mode: options.mode ?? "all" });
  const analysis = analyzeSchedule(queried.events, catalog);
  const clashes = analysis.conflicts.map(
    (c) =>
      `${c.resource === "classGroup" ? "Class" : c.resource} ${c.resourceName} double-booked on ${c.date}: "${c.titles[0]}" overlaps "${c.titles[1]}" (${c.overlapMinutes} min).`
  );
  const shown = clashes.slice(0, 20);
  const text = [
    scopeLine(queried.scope),
    clashes.length === 0
      ? "No overlaps found in this scope."
      : `${clashes.length} overlap(s) found. ${shown.join(" ")}${clashes.length > shown.length ? ` And ${clashes.length - shown.length} more.` : ""}`,
  ].join("\n");
  return { tool, text, data: { scope: queried.scope, clashCount: clashes.length, clashes: shown } };
}

/** Run a read-only tool and record the run in the audit trail. */
export async function runToolAudited(
  tool: AgentTool,
  actorName: string = AGENT_NAME,
  options: AgentToolOptions = {}
): Promise<{ result: ToolResult; activity: AuditEntry }> {
  const result = await runTool(tool, options);
  const activity = await logActivity({
    actorType: "AGENT",
    actorName,
    action:
      tool === "summarize-today"
        ? "RUN_TOOL_SUMMARIZE"
        : tool === "find-duplicates"
          ? "RUN_TOOL_DUPLICATE_SCAN"
          : tool === "get-schedule"
            ? "RUN_TOOL_GET_SCHEDULE"
            : tool === "analyze-schedule"
              ? "RUN_TOOL_ANALYZE_SCHEDULE"
              : "RUN_TOOL_CLASH_SCAN",
    summary:
      tool === "summarize-today"
        ? "Summarized the requested schedule scope"
        : tool === "find-duplicates"
          ? "Scanned the catalog for duplicates"
          : tool === "get-schedule"
            ? "Retrieved scoped schedule data"
            : tool === "analyze-schedule"
              ? "Analyzed the scoped schedule (workload, gaps, rooms, subjects)"
              : "Scanned the schedule for overlaps",
    result: result.text,
    status: "EXECUTED",
  });
  return { result, activity };
}
