# SimSchedule: Simulation Scheduler

A scheduling system for **school teaching timetables, exam timetables and
planning calendars:** day/week boards by teacher or by class, with
clash-checked scheduling (no teacher, room or class double-booked).

The board uses Panelo UI's `dashboard-pages-13` block ("Home Care Schedule")
with its design kept exactly, re-skinned from home-care visits to school
lessons/exams: rows are teachers, blocks are lessons and exam papers, areas
are school blocks, and the dotted links are passing time between lessons.

```tsx
// app/page.tsx
import SchedulePage from "@/components/panelo-ui/blocks/dashboard-pages/thirteen";

export default function SchedulePageDemo() {
  return <SchedulePage />;
}
```

Install (both editions were run; the UI SDK edition's `ui/*` files replace
the Base UI ones at the same paths. The block itself is identical):

```bash
npx shadcn@latest add @panelo/dashboard-pages-13-base
npx shadcn@latest add @panelo/dashboard-pages-13
```

## Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend + backend | **TypeScript end-to-end:** Next.js 16 (App Router), React 19, Tailwind CSS v4 | Panelo blocks are built for exactly this stack; one language for UI, API and validation |
| UI | shadcn/ui + Panelo UI (`components/panelo-ui`) | Source-owned components, fitted by the shadcn CLI |
| API | Next.js Route Handlers + Zod | Server-side clash detection so the API can never double-book |
| Database | **PostgreSQL via Prisma** (`prisma/schema.prisma`) | Teachers, rooms, class groups, subjects, terms and schedule events, with indexes on every clash query |
| Auto-scheduling (Phase 2) | Python + FastAPI + **OR-Tools CP-SAT** | Constraint optimisation for generating whole timetables. See [`docs/python-solver-service.md`](docs/python-solver-service.md) |

### Why not Python for everything, or TypeScript for everything?

Panelo mandates React/Next.js, so the frontend is TypeScript regardless.
Manual scheduling + clash checks are trivial in TypeScript and deploy as one
Vercel project. *Generating* a clash-free timetable for a whole school is a
hard optimisation problem where OR-Tools CP-SAT (Python) is the strongest
open tool, so it becomes a small CPU-bound service later, called by the
Next.js API, instead of forcing two languages and two deploys on day one.

## API

| Route | Purpose |
|---|---|
| `GET /api/health` | Liveness + active storage backend |
| `GET /api/events?kind=teaching\|exam\|meeting\|other` | List scheduled items |
| `POST /api/events` | Create a lesson/exam: `409` with clashes if teacher/room/class is busy |
| `POST /api/scheduling/clash-check` | Dry-run clash detection for a candidate event |
| `GET /api/catalog` | Teachers, rooms and class groups |
| `POST /api/catalog/class-groups` | Find a class group by name or create it |

Clash rules live in one tested place: `lib/scheduling/clash.ts`.
Storage is Postgres (Supabase) through the repository layer in
`lib/scheduling/repository.ts`, with indexes on every scheduling query and
database exclusion constraints that block teacher and room double-booking.
Without `DATABASE_URL` the API falls back to an in-memory demo store, and
`/api/health` reports which backend is active. The board loads catalog and
events from the API and falls back to static demo data if the API is empty.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

## Database (Supabase Postgres)

1. Create a project in Supabase and copy the pooler connection strings from
   Dashboard > Connect (transaction pooler for `DATABASE_URL`, session
   pooler for `DIRECT_URL`). See `.env.example`.
2. `cp .env.example .env` and fill in your values. `.env` is gitignored.
3. `npx prisma migrate deploy` applies the committed migrations, including
   FK indexes and the teacher/room exclusion constraints.
4. `npx prisma db seed` loads the demo school, term, teachers, rooms,
   classes, subjects, and the seeded week of lessons and exams.
5. Set the same `DATABASE_URL` and `DIRECT_URL` variables in Vercel.

## Roadmap

- [x] Panelo schedule board, re-skinned for schools (teaching + exams)
- [x] Clash-checked scheduling API (teacher / room / class group)
- [x] Postgres schema (Prisma): schools, terms, teachers, rooms, classes, events
- [x] Persist events in Postgres (Supabase): migrations, indexes, exclusion constraints, seeded demo week, board wired to the API
- [ ] Class-group exclusion constraint once the seed timetable is clash-free by class
- [ ] Auth + roles (admin, teacher, student views)
- [ ] Python OR-Tools solver service: generate & repair whole timetables
- [ ] Imports (CSV/Excel class lists), iCal/Google Calendar export, print views

Design credit: [Panelo UI](https://paneloui.com) `dashboard-pages-13` (MIT).
