# Phase 2 — Python auto-scheduling service (planned)

The TypeScript clash checker (`lib/scheduling/clash.ts`) only *validates* a
human-made timetable. Generating a whole timetable automatically is a
constraint-optimisation problem, and the strongest open tool for it is
**OR-Tools CP-SAT** (Python).

## Planned service

- **Stack:** Python 3.12 + FastAPI + OR-Tools CP-SAT + SQLAlchemy
- **Deploy:** separate container (Render / Fly.io / Cloud Run) — CP-SAT runs
  are CPU-heavy and long-running, so they don't belong in Vercel functions.
- **Boundary:** the Next.js app calls it over HTTP behind the same seam as
  today's clash check:

  ```
  POST /solver/generate   { termId, constraints } -> { events[] | infeasible }
  POST /solver/repair     { events[], disruption } -> { events[] }
  ```

## Solver model (sketch)

Variables: one boolean per (subject-lesson, teacher, room, slot) option.
Hard constraints:

- a class group has at most one lesson per slot
- a teacher / room is used by at most one lesson per slot
- exam papers for the same class group never overlap; invigilators unique

Soft constraints (weighted in the objective):

- spread lessons across the week, avoid last-period overload
- room capacity / subject-room fit (science needs a lab)
- minimise teacher gaps and room changes

The Next.js API stays the system of record (Postgres via Prisma); the solver
only *proposes* events, which are saved after the normal clash check.
