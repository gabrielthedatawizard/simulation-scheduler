"""SimSchedule timetable solver service (OR-Tools CP-SAT).

The Next.js app sends a scoped dataset (teachers, rooms, classes, subjects,
weekly requirements, availability, and existing busy blocks) plus the week
to fill. The solver places every required lesson exactly once, respecting
hard constraints (one lesson per teacher, room, and class per slot, plus
availability, existing busy blocks, and room capacity when known), and
maximizing soft preferences (assigned teacher, department and room-type fit).

It never writes to the database. Results return to Next.js as candidate
events that become human-approved proposals.
"""

import os
from datetime import datetime, timedelta, timezone
from math import ceil

from fastapi import FastAPI, Header, HTTPException
from ortools.sat.python import cp_model
from pydantic import BaseModel, Field


class TeacherIn(BaseModel):
    id: str
    name: str
    department: str = ""


class RoomIn(BaseModel):
    id: str
    name: str
    block: str = ""
    capacity: int | None = None
    roomType: str = "Standard"


class ClassIn(BaseModel):
    id: str
    name: str
    size: int | None = None


class SubjectIn(BaseModel):
    id: str
    name: str


class RequirementIn(BaseModel):
    classGroupId: str
    subjectId: str | None = None
    subjectName: str | None = None
    teacherId: str | None = None
    kind: str = "teaching"
    lessonsPerWeek: int = Field(ge=1, le=40)
    durationMinutes: int = Field(default=60, ge=5, le=480)


class AvailabilityIn(BaseModel):
    teacherId: str
    weekday: int = Field(ge=0, le=6)
    startMinute: int = Field(ge=0, le=1440)
    endMinute: int = Field(ge=0, le=1440)


class ExistingEventIn(BaseModel):
    teacherId: str = ""
    roomId: str = ""
    classGroupId: str = ""
    start: str
    end: str


class GenerateRequest(BaseModel):
    weekStart: str
    dayStartMinutes: int = 420
    dayEndMinutes: int = 1140
    periodMinutes: int = 60
    maxSeconds: float = 20
    teachers: list[TeacherIn]
    rooms: list[RoomIn]
    classGroups: list[ClassIn]
    subjects: list[SubjectIn] = []
    requirements: list[RequirementIn]
    availability: list[AvailabilityIn] = []
    existingEvents: list[ExistingEventIn] = []


app = FastAPI(title="SimSchedule Solver", version="1.0.0")


def check_secret(x_solver_secret: str | None) -> None:
    expected = os.environ.get("SOLVER_SECRET", "").strip()
    if expected and x_solver_secret != expected:
        raise HTTPException(status_code=401, detail="Invalid solver secret.")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "solver": "ortools-cp-sat"}


def room_fit_bonus(subject_name: str, room_type: str) -> int:
    s = subject_name.lower()
    t = room_type.lower()
    if any(k in s for k in ("bio", "chem", "phys", "science")) and "lab" in t:
        return 30
    if "art" in s and "studio" in t:
        return 30
    if "ict" in s or "computer" in s:
        return 30 if "computer" in t else 0
    if "physical" in s or s == "pe":
        return 30 if ("sport" in t or "hall" in t) else 0
    return 5


@app.post("/solver/generate")
def generate(req: GenerateRequest, x_solver_secret: str | None = Header(default=None)) -> dict:
    check_secret(x_solver_secret)

    try:
        week_start = datetime.strptime(req.weekStart, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    except ValueError:
        raise HTTPException(status_code=400, detail="weekStart must be YYYY-MM-DD.")

    if req.dayEndMinutes <= req.dayStartMinutes or req.periodMinutes <= 0:
        raise HTTPException(status_code=400, detail="Invalid day window or period length.")

    subjects_by_id = {s.id: s.name for s in req.subjects}
    classes_by_id = {c.id: c.name for c in req.classGroups}
    availability_by_teacher: dict[str, dict[int, list[tuple[int, int]]]] = {}
    for a in req.availability:
        availability_by_teacher.setdefault(a.teacherId, {}).setdefault(a.weekday, []).append(
            (a.startMinute, a.endMinute)
        )

    # Existing busy blocks inside the requested week: (resource kind, id, weekday, startMinute, endMinute)
    busy: list[tuple[str, str, int, int, int]] = []
    week_end = week_start + timedelta(days=7)
    for e in req.existingEvents:
        try:
            start = datetime.fromisoformat(e.start.replace("Z", "+00:00"))
            end = datetime.fromisoformat(e.end.replace("Z", "+00:00"))
        except ValueError:
            continue
        if start < week_start or start >= week_end:
            continue
        weekday = start.weekday()
        s_min = start.hour * 60 + start.minute
        e_min = end.hour * 60 + end.minute if end.date() == start.date() else req.dayEndMinutes
        if e.teacherId:
            busy.append(("teacher", e.teacherId, weekday, s_min, e_min))
        if e.roomId:
            busy.append(("room", e.roomId, weekday, s_min, e_min))
        if e.classGroupId:
            busy.append(("class", e.classGroupId, weekday, s_min, e_min))

    model = cp_model.CpModel()

    # One bool per (occurrence, teacher, room, day, start slot).
    variables: dict[tuple, cp_model.IntVar] = {}
    combo_meta: dict[tuple, dict] = {}
    objective_terms: list[tuple[cp_model.IntVar, int]] = []
    occurrence_vars: dict[tuple, list[cp_model.IntVar]] = {}

    slot_starts = list(range(req.dayStartMinutes, req.dayEndMinutes, req.periodMinutes))

    for req_index, requirement in enumerate(req.requirements):
        subject_name = (
            requirement.subjectName
            or subjects_by_id.get(requirement.subjectId or "", "")
            or "Lesson"
        )
        if requirement.teacherId:
            teacher_candidates = [t for t in req.teachers if t.id == requirement.teacherId]
        else:
            # Prune unassigned teacher candidates to the best department matches.
            def teacher_score(t: TeacherIn) -> int:
                if t.department and subject_name.lower() in t.department.lower():
                    return 2
                if t.department and t.department.lower() in subject_name.lower():
                    return 1
                return 0

            teacher_candidates = sorted(req.teachers, key=lambda t: -teacher_score(t))[:3]
        if requirement.teacherId and not teacher_candidates:
            return {"status": "INFEASIBLE", "message": f"Assigned teacher {requirement.teacherId} is not in the dataset.", "events": []}
        duration_slots = max(1, ceil(requirement.durationMinutes / req.periodMinutes))
        class_size = None
        for c in req.classGroups:
            if c.id == requirement.classGroupId:
                class_size = c.size

        # Prune rooms to the best fits that satisfy capacity (keeps the model tractable).
        fitting_rooms = [r for r in req.rooms if class_size is None or r.capacity is None or r.capacity >= class_size]
        ranked_rooms = sorted(fitting_rooms, key=lambda r: (-room_fit_bonus(subject_name, r.roomType), r.capacity or 9999))
        candidate_rooms = ranked_rooms[:6]

        for occurrence in range(requirement.lessonsPerWeek):
            occ_key = (req_index, occurrence)
            occ_vars: list[cp_model.IntVar] = []
            for teacher in teacher_candidates:
                for room in candidate_rooms:
                    if class_size is not None and room.capacity is not None and room.capacity < class_size:
                        continue
                    teacher_windows = availability_by_teacher.get(teacher.id)
                    for weekday in range(5):
                        # Teachers with any availability rows are only available inside them.
                        if teacher_windows is not None and weekday not in teacher_windows:
                            continue
                        windows = teacher_windows.get(weekday) if teacher_windows else None
                        for slot_index, start_minute in enumerate(slot_starts):
                            end_minute = start_minute + duration_slots * req.periodMinutes
                            if end_minute > req.dayEndMinutes:
                                continue
                            if windows is not None and not any(
                                w_start <= start_minute and end_minute <= w_end for w_start, w_end in windows
                            ):
                                continue
                            blocked = False
                            for kind, rid, day, s_min, e_min in busy:
                                if day != weekday:
                                    continue
                                if (
                                    (kind == "teacher" and rid == teacher.id)
                                    or (kind == "room" and rid == room.id)
                                    or (kind == "class" and rid == requirement.classGroupId)
                                ) and start_minute < e_min and s_min < end_minute:
                                    blocked = True
                                    break
                            if blocked:
                                continue
                            key = (req_index, occurrence, teacher.id, room.id, weekday, slot_index)
                            var = model.NewBoolVar(f"v_{len(variables)}")
                            variables[key] = var
                            combo_meta[key] = {
                                "requirement": requirement,
                                "subjectName": subject_name,
                                "teacher": teacher,
                                "room": room,
                                "weekday": weekday,
                                "startMinute": start_minute,
                                "endMinute": end_minute,
                                "durationSlots": duration_slots,
                            }
                            occ_vars.append(var)
                            score = 0
                            if requirement.teacherId and teacher.id == requirement.teacherId:
                                score += 1000
                            if teacher.department and subject_name.lower() in teacher.department.lower():
                                score += 400
                            elif teacher.department and teacher.department.lower() in subject_name.lower():
                                score += 200
                            score += room_fit_bonus(subject_name, room.roomType) * 10
                            score -= slot_index
                            objective_terms.append((var, score))
            if not occ_vars:
                return {
                    "status": "INFEASIBLE",
                    "message": f"No feasible placement exists for occurrence {occurrence + 1} of requirement {req_index}. Check availability, rooms, and existing events.",
                    "events": [],
                }
            occurrence_vars[occ_key] = occ_vars
            model.Add(sum(occ_vars) == 1)

    # At most one lesson per teacher, room, and class in any covered slot.
    def add_resource_constraints(kind: str):
        cover: dict[tuple, list[cp_model.IntVar]] = {}
        for key, var in variables.items():
            meta = combo_meta[key]
            rid = (
                meta["teacher"].id
                if kind == "teacher"
                else meta["room"].id
                if kind == "room"
                else meta["requirement"].classGroupId
            )
            for offset in range(meta["durationSlots"]):
                cover.setdefault((rid, meta["weekday"], meta["startMinute"] // req.periodMinutes + offset if False else _slot_index(req, meta["startMinute"]) + offset), []).append(var)
        for group in cover.values():
            if len(group) > 1:
                model.Add(sum(group) <= 1)

    def _slot_index(request: GenerateRequest, start_minute: int) -> int:
        return (start_minute - request.dayStartMinutes) // request.periodMinutes

    add_resource_constraints("teacher")
    add_resource_constraints("room")
    add_resource_constraints("class")

    model.Maximize(sum(var * weight for var, weight in objective_terms))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = float(min(max(req.maxSeconds, 1), 120))
    solver.parameters.num_search_workers = 8
    status = solver.Solve(model)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        name = solver.StatusName(status)
        return {
            "status": "INFEASIBLE" if status == cp_model.INFEASIBLE else "UNKNOWN",
            "message": f"The solver could not place all requirements ({name}). Relax availability, add rooms, or reduce lessons per week.",
            "events": [],
        }

    events = []
    for key, var in variables.items():
        if solver.Value(var) != 1:
            continue
        meta = combo_meta[key]
        requirement: RequirementIn = meta["requirement"]
        day = week_start + timedelta(days=int(meta["weekday"]))
        start_dt = day + timedelta(minutes=int(meta["startMinute"]))
        end_dt = day + timedelta(minutes=int(meta["endMinute"]))
        class_name = classes_by_id.get(requirement.classGroupId, requirement.classGroupId)
        title_subject = meta["subjectName"]
        events.append(
            {
                "kind": requirement.kind.lower(),
                "title": f"{class_name} · {title_subject}",
                "subject": title_subject,
                "teacherId": meta["teacher"].id,
                "roomId": meta["room"].id,
                "classGroupId": requirement.classGroupId,
                "start": start_dt.strftime("%Y-%m-%dT%H:%M:%S.000Z"),
                "end": end_dt.strftime("%Y-%m-%dT%H:%M:%S.000Z"),
            }
        )

    events.sort(key=lambda e: (e["start"], e["title"]))
    return {
        "status": "OPTIMAL" if status == cp_model.OPTIMAL else "FEASIBLE",
        "events": events,
        "message": f"Placed {len(events)} lessons. Score basis: assigned teacher, department fit, room fit, earlier slots preferred.",
    }
