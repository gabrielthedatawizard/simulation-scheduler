import { proposeAction } from "./agent";
import { getCatalog, getTermConfig, listAvailability, listRequirements, querySchedule } from "./repository";
import { eventInputSchema } from "./validation";
import type { AuditEntry } from "./types";

/**
 * Client for the external Python OR-Tools solver service.
 *
 * The solver calculates placements; Cion reasons over its output. Solver
 * results never write directly: they become CREATE_EVENTS proposals that
 * pass the normal clash check and human approval like any other proposal.
 * Configure SOLVER_URL (service base URL) and optionally SOLVER_SECRET.
 */

export class SolverNotConfiguredError extends Error {}
export class SolverInfeasibleError extends Error {}

const DAY_MS = 86_400_000;

function mondayOf(dateStr: string): string {
  const d = new Date(Date.parse(`${dateStr}T00:00:00.000Z`));
  const dow = d.getUTCDay();
  return new Date(d.getTime() - ((dow + 6) % 7) * DAY_MS).toISOString().slice(0, 10);
}

interface SolverResponseEvent {
  kind?: string;
  title?: string;
  subject?: string;
  teacherId?: string;
  roomId?: string;
  classGroupId?: string;
  start?: string;
  end?: string;
}

export async function generateScheduleProposal(
  actorName: string,
  weekStart?: string
): Promise<AuditEntry> {
  const solverUrl = process.env.SOLVER_URL?.trim();
  if (!solverUrl) {
    throw new SolverNotConfiguredError(
      "Solver service is not configured. Set SOLVER_URL to the Python solver service base URL."
    );
  }

  const catalog = await getCatalog();
  const termConfig = await getTermConfig();
  const allRequirements = await listRequirements();
  const requirements = termConfig.termId
    ? allRequirements.filter((r) => r.termId === termConfig.termId)
    : allRequirements;
  const effectiveRequirements = requirements.length > 0 ? requirements : allRequirements;
  const availability = await listAvailability();

  let anchor = weekStart;
  if (!anchor) {
    const latest = await querySchedule({ mode: "latest-day" });
    anchor = mondayOf(latest.scope.anchorDate);
  } else {
    anchor = mondayOf(anchor);
  }

  const existing = await querySchedule({ mode: "week", date: anchor });
  const requestBody = {
    weekStart: anchor,
    dayStartMinutes: termConfig.dayStartMinutes,
    dayEndMinutes: termConfig.dayEndMinutes,
    periodMinutes: termConfig.periodMinutes,
    maxSeconds: 30,
    teachers: catalog.teachers.map((t) => ({ id: t.id, name: t.name, department: t.department })),
    rooms: catalog.rooms.map((r) => ({ id: r.id, name: r.name, block: r.block, capacity: r.capacity ?? null, roomType: r.roomType ?? "Standard" })),
    classGroups: catalog.classGroups.map((c) => ({ id: c.id, name: c.name, size: c.size ?? null })),
    subjects: catalog.subjects.map((s) => ({ id: s.id, name: s.name })),
    requirements: effectiveRequirements.map((r) => ({
      classGroupId: r.classGroupId,
      subjectId: r.subjectId ?? null,
      subjectName: r.subjectName ?? null,
      teacherId: r.teacherId ?? null,
      kind: r.kind,
      lessonsPerWeek: r.lessonsPerWeek,
      durationMinutes: r.durationMinutes,
    })),
    availability: availability.map((a) => ({
      teacherId: a.teacherId,
      weekday: a.weekday,
      startMinute: a.startMinute,
      endMinute: a.endMinute,
    })),
    existingEvents: existing.events.map((e) => ({
      teacherId: e.teacherId,
      roomId: e.roomId,
      classGroupId: e.classGroupId,
      start: e.start,
      end: e.end,
    })),
  };

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.SOLVER_SECRET) headers["x-solver-secret"] = process.env.SOLVER_SECRET;

  let response: Response;
  try {
    response = await fetch(`${solverUrl.replace(/\/$/, "")}/solver/generate`, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(150_000),
    });
  } catch (error) {
    throw new Error(
      `Solver service unreachable at ${solverUrl}: ${error instanceof Error ? error.message : "network error"}`
    );
  }

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Solver service responded ${response.status}: ${text.slice(0, 300)}`);
  }

  let data: { status?: string; events?: SolverResponseEvent[]; message?: string };
  try {
    data = JSON.parse(text) as { status?: string; events?: SolverResponseEvent[]; message?: string };
  } catch {
    throw new Error("Solver service returned an invalid response.");
  }

  if (data.status === "INFEASIBLE" || data.status === "UNKNOWN" || !Array.isArray(data.events)) {
    throw new SolverInfeasibleError(
      data.message ??
        `The solver could not place the requirements (${data.status ?? "no status"}). Relax constraints such as availability, rooms, or lessons per week, then try again.`
    );
  }
  if (data.events.length === 0) {
    throw new SolverInfeasibleError("The solver returned no lessons. Check that requirements exist in Manage > Schedule inputs.");
  }

  const validated: import("./validation").EventInput[] = [];
  let invalid = 0;
  for (const raw of data.events) {
    const parsed = eventInputSchema.safeParse(raw);
    if (parsed.success) validated.push(parsed.data);
    else invalid++;
  }
  if (invalid > 0) {
    throw new Error(`Solver returned ${invalid} invalid event(s); nothing was proposed.`);
  }

  return proposeAction({ type: "CREATE_EVENTS", events: validated }, actorName);
}
