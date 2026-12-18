import type { Catalog, ScheduleEvent } from "./types";
import { overlaps } from "./clash";

/**
 * Deterministic timetable analysis (data intelligence layer 2).
 *
 * Pure functions over an already-scoped event set plus the catalog. The AI
 * interprets these findings; it never has to recount or re-derive them.
 * School-day window follows the board's 07:00 to 19:00 track.
 */

export const DAY_START_MINUTES = 7 * 60;
export const DAY_END_MINUTES = 19 * 60;

export interface Conflict {
  resource: "teacher" | "room" | "classGroup";
  resourceName: string;
  eventIds: [string, string];
  titles: [string, string];
  overlapMinutes: number;
  date: string;
}

export interface WorkloadRow {
  id: string;
  name: string;
  events: number;
  exams: number;
  minutes: number;
  hours: number;
  days: number;
  gapCount: number;
  gapMinutes: number;
  longestGapMinutes: number;
}

export interface GapRow {
  ownerType: "teacher" | "classGroup";
  ownerName: string;
  date: string;
  afterTitle: string;
  beforeTitle: string;
  gapMinutes: number;
  roomChange: boolean;
}

export interface RoomUtilizationRow {
  id: string;
  name: string;
  block: string;
  capacity?: number;
  events: number;
  minutes: number;
  utilizationPercent: number;
}

export interface SubjectRow {
  subject: string;
  events: number;
  exams: number;
  minutes: number;
  sharePercent: number;
}

export interface Violation {
  severity: "high" | "medium" | "low";
  kind: string;
  message: string;
}

export interface ScheduleAnalysis {
  totalEvents: number;
  totalMinutes: number;
  distinctDates: string[];
  byKind: Record<string, number>;
  byStatus: Record<string, number>;
  conflicts: Conflict[];
  teacherWorkload: WorkloadRow[];
  classWorkload: WorkloadRow[];
  teacherGaps: GapRow[];
  classGaps: GapRow[];
  roomUtilization: RoomUtilizationRow[];
  subjectDistribution: SubjectRow[];
  dayDistribution: { date: string; events: number; exams: number; minutes: number }[];
  timelineDensity: { hour: number; events: number; minutes: number }[];
  violations: Violation[];
  recommendations: string[];
}

const minutesOf = (e: ScheduleEvent) => Math.max(0, Math.round((new Date(e.end).getTime() - new Date(e.start).getTime()) / 60_000));
const dateOf = (iso: string) => iso.slice(0, 10);
const clockOf = (iso: string) => iso.slice(11, 16);
const round1 = (n: number) => Math.round(n * 10) / 10;

function subjectNameOf(event: ScheduleEvent): string {
  if (event.subject) return event.subject;
  const after = event.title.split("·")[1]?.trim();
  if (after) return after.replace(/\s+Practical Exam$/, "").replace(/\s+Exam$/, "");
  return event.kind === "exam" ? "Exam (unspecified subject)" : "Unspecified";
}

function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return map;
}

function gapsFor(events: ScheduleEvent[], ownerOf: (e: ScheduleEvent) => string, ownerType: "teacher" | "classGroup", roomName: (id: string) => string): GapRow[] {
  const gaps: GapRow[] = [];
  const byOwnerDate = groupBy(events, (e) => `${ownerOf(e)}|${dateOf(e.start)}`);
  for (const list of byOwnerDate.values()) {
    const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start));
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      const gap = Math.round((new Date(curr.start).getTime() - new Date(prev.end).getTime()) / 60_000);
      if (gap > 0) {
        gaps.push({
          ownerType,
          ownerName: ownerOf(curr),
          date: dateOf(curr.start),
          afterTitle: prev.title,
          beforeTitle: curr.title,
          gapMinutes: gap,
          roomChange: roomName(prev.roomId) !== roomName(curr.roomId),
        });
      }
    }
  }
  return gaps.sort((a, b) => b.gapMinutes - a.gapMinutes);
}

function workload(
  events: ScheduleEvent[],
  entities: { id: string; name: string }[],
  keyOf: (e: ScheduleEvent) => string,
  gaps: GapRow[],
  ownerType: "teacher" | "classGroup"
): WorkloadRow[] {
  const byEntity = groupBy(events, keyOf);
  return entities
    .map((entity) => {
      const list = byEntity.get(entity.id) ?? [];
      const ownGaps = gaps.filter((g) => g.ownerType === ownerType && g.ownerName === entity.name);
      const minutes = list.reduce((sum, e) => sum + minutesOf(e), 0);
      return {
        id: entity.id,
        name: entity.name,
        events: list.length,
        exams: list.filter((e) => e.kind === "exam").length,
        minutes,
        hours: round1(minutes / 60),
        days: new Set(list.map((e) => dateOf(e.start))).size,
        gapCount: ownGaps.length,
        gapMinutes: ownGaps.reduce((s, g) => s + g.gapMinutes, 0),
        longestGapMinutes: ownGaps.reduce((s, g) => Math.max(s, g.gapMinutes), 0),
      };
    })
    .sort((a, b) => b.minutes - a.minutes);
}

export function analyzeSchedule(events: ScheduleEvent[], catalog: Catalog): ScheduleAnalysis {
  const teacherName = (id: string) => catalog.teachers.find((t) => t.id === id)?.name ?? id;
  const roomName = (id: string) => catalog.rooms.find((r) => r.id === id)?.name ?? id;
  const className = (id: string) => catalog.classGroups.find((c) => c.id === id)?.name ?? id;

  const distinctDates = [...new Set(events.map((e) => dateOf(e.start)))].sort();

  // Conflicts (pairwise, same rules as the clash checker).
  const conflicts: Conflict[] = [];
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      if (!overlaps(a.start, a.end, b.start, b.end)) continue;
      const overlapMinutes = Math.round(
        (Math.min(new Date(a.end).getTime(), new Date(b.end).getTime()) -
          Math.max(new Date(a.start).getTime(), new Date(b.start).getTime())) /
          60_000
      );
      const push = (resource: Conflict["resource"], resourceName: string) =>
        conflicts.push({ resource, resourceName, eventIds: [a.id, b.id], titles: [a.title, b.title], overlapMinutes, date: dateOf(a.start) });
      if (a.teacherId === b.teacherId) push("teacher", teacherName(a.teacherId));
      if (a.roomId === b.roomId) push("room", roomName(a.roomId));
      if (a.classGroupId === b.classGroupId) push("classGroup", className(a.classGroupId));
    }
  }

  const teacherGaps = gapsFor(events, (e) => teacherName(e.teacherId), "teacher", roomName);
  const classGaps = gapsFor(events, (e) => className(e.classGroupId), "classGroup", roomName);

  const teacherWorkload = workload(events, catalog.teachers, (e) => e.teacherId, teacherGaps, "teacher");
  const classWorkload = workload(events, catalog.classGroups, (e) => e.classGroupId, classGaps, "classGroup");

  const windowMinutes = Math.max(1, distinctDates.length) * (DAY_END_MINUTES - DAY_START_MINUTES);
  const roomUtilization: RoomUtilizationRow[] = catalog.rooms
    .map((room) => {
      const list = events.filter((e) => e.roomId === room.id);
      const minutes = list.reduce((s, e) => s + minutesOf(e), 0);
      return {
        id: room.id,
        name: room.name,
        block: room.block,
        capacity: room.capacity,
        events: list.length,
        minutes,
        utilizationPercent: round1((minutes / windowMinutes) * 100),
      };
    })
    .sort((a, b) => b.minutes - a.minutes);

  const totalMinutes = events.reduce((s, e) => s + minutesOf(e), 0);
  const subjectMap = new Map<string, SubjectRow>();
  for (const e of events) {
    const subject = subjectNameOf(e);
    const row = subjectMap.get(subject) ?? { subject, events: 0, exams: 0, minutes: 0, sharePercent: 0 };
    row.events++;
    if (e.kind === "exam") row.exams++;
    row.minutes += minutesOf(e);
    subjectMap.set(subject, row);
  }
  const subjectDistribution = [...subjectMap.values()]
    .map((r) => ({ ...r, sharePercent: totalMinutes > 0 ? round1((r.minutes / totalMinutes) * 100) : 0 }))
    .sort((a, b) => b.minutes - a.minutes);

  const dayDistribution = distinctDates.map((date) => {
    const list = events.filter((e) => dateOf(e.start) === date);
    return { date, events: list.length, exams: list.filter((e) => e.kind === "exam").length, minutes: list.reduce((s, e) => s + minutesOf(e), 0) };
  });

  const timelineDensity = Array.from({ length: DAY_END_MINUTES / 60 - DAY_START_MINUTES / 60 }, (_, i) => {
    const hour = DAY_START_MINUTES / 60 + i;
    const starting = events.filter((e) => new Date(e.start).getUTCHours() === hour);
    return { hour, events: starting.length, minutes: starting.reduce((s, e) => s + minutesOf(e), 0) };
  });

  const violations: Violation[] = [];
  for (const c of conflicts) {
    violations.push({
      severity: "high",
      kind: "overlap",
      message: `${c.resource === "classGroup" ? "Class" : c.resource} ${c.resourceName} double-booked on ${c.date}: "${c.titles[0]}" overlaps "${c.titles[1]}" by ${c.overlapMinutes} minutes.`,
    });
  }
  for (const e of events) {
    const startMin = new Date(e.start).getUTCHours() * 60 + new Date(e.start).getUTCMinutes();
    const endMin = new Date(e.end).getUTCHours() * 60 + new Date(e.end).getUTCMinutes();
    if (startMin < DAY_START_MINUTES || endMin > DAY_END_MINUTES || e.end.slice(0, 10) !== e.start.slice(0, 10)) {
      violations.push({
        severity: "medium",
        kind: "outside-hours",
        message: `"${e.title}" runs ${clockOf(e.start)} to ${clockOf(e.end)} on ${dateOf(e.start)}, outside the 07:00 to 19:00 school day.`,
      });
    }
  }
  const perTeacherDay = groupBy(events, (e) => `${e.teacherId}|${dateOf(e.start)}`);
  for (const [key, list] of perTeacherDay) {
    const minutes = list.reduce((s, e) => s + minutesOf(e), 0);
    if (minutes > 480) {
      const teacherId = key.split("|")[0];
      violations.push({ severity: "medium", kind: "long-teacher-day", message: `${teacherName(teacherId)} is scheduled for ${round1(minutes / 60)} hours on ${key.split("|")[1]}, over the 8 hour review threshold.` });
    }
  }
  const perClassDay = groupBy(events, (e) => `${e.classGroupId}|${dateOf(e.start)}`);
  for (const [key, list] of perClassDay) {
    const minutes = list.reduce((s, e) => s + minutesOf(e), 0);
    if (minutes > 480) {
      const classId = key.split("|")[0];
      violations.push({ severity: "medium", kind: "long-class-day", message: `${className(classId)} has ${round1(minutes / 60)} scheduled hours on ${key.split("|")[1]}, over the 8 hour review threshold.` });
    }
  }
  for (const g of teacherGaps) {
    if (g.gapMinutes >= 90) {
      violations.push({ severity: "low", kind: "long-teacher-gap", message: `${g.ownerName} has a ${g.gapMinutes} minute gap on ${g.date} between "${g.afterTitle}" and "${g.beforeTitle}".` });
    }
  }

  const recommendations: string[] = [];
  if (conflicts.length > 0) {
    recommendations.push(`Resolve the ${conflicts.length} overlap(s) first; they are hard conflicts, not preferences. Start with ${conflicts[0].resourceName} on ${conflicts[0].date}.`);
  }
  const activeTeachers = teacherWorkload.filter((t) => t.minutes > 0);
  if (activeTeachers.length > 1) {
    const max = activeTeachers[0];
    const min = activeTeachers[activeTeachers.length - 1];
    if (min.minutes > 0 && max.minutes > min.minutes * 1.5) {
      recommendations.push(`Workload is uneven: ${max.name} carries ${max.hours}h against ${min.name} at ${min.hours}h. Consider moving suitable lessons from ${max.name} to ${min.name}.`);
    }
  }
  const topGap = teacherGaps[0];
  if (topGap && topGap.gapMinutes >= 60) {
    recommendations.push(`The longest teacher idle gap is ${topGap.gapMinutes} minutes for ${topGap.ownerName} on ${topGap.date}. Tightening that day is the single easiest efficiency win.`);
  }
  const unusedRooms = roomUtilization.filter((r) => r.minutes === 0);
  if (unusedRooms.length > 0 && events.length > 0) {
    recommendations.push(`${unusedRooms.length} room(s) are unused in this scope (${unusedRooms.slice(0, 3).map((r) => r.name).join(", ")}). Check whether they are genuinely surplus or misassigned.`);
  }
  const topSubject = subjectDistribution[0];
  if (topSubject && totalMinutes > 0 && topSubject.sharePercent >= 40) {
    recommendations.push(`${topSubject.subject} takes ${topSubject.sharePercent}% of scheduled time. Confirm that concentration is intended by the curriculum plan.`);
  }
  if (violations.length === 0) {
    recommendations.push("No hard violations found in this scope. Remaining improvements are preference-level (gaps and balance), which the detailed rows above let you review.");
  }

  const byKind: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  for (const e of events) {
    byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
    byStatus[e.status] = (byStatus[e.status] ?? 0) + 1;
  }

  return {
    totalEvents: events.length,
    totalMinutes,
    distinctDates,
    byKind,
    byStatus,
    conflicts,
    teacherWorkload,
    classWorkload,
    teacherGaps,
    classGaps,
    roomUtilization,
    subjectDistribution,
    dayDistribution,
    timelineDensity,
    violations,
    recommendations,
  };
}
