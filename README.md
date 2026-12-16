# SimSchedule — Simulation Scheduler

A scheduling system for **school teaching timetables, exam timetables and
planning calendars** — day/week boards by teacher or by class, with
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
the Base UI ones at the same paths — the block itself is identical):

```bash
npx shadcn@latest add @panelo/dashboard-pages-13-base
npx shadcn@latest add @panelo/dashboard-pages-13
```

## Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend + backend | **TypeScript end-to-end** — Next.js 16 (App Router), React 19, Tailwind CSS v4 | Panelo blocks are built for exactly this stack; one language for UI, API and validation |
| UI | shadcn/ui + Panelo UI (`components/panelo-ui`) | Source-owned components, fitted by the shadcn CLI |
| API | Next.js Route Handlers + Zod | Server-side clash detection so the API can never double-book |
| Database | **PostgreSQL via Prisma** (`prisma/schema.prisma`) | Teachers, rooms, class groups, subjects, terms and schedule events, with indexes on every clash query |
| Auto-scheduling (Phase 2) | Python + FastAPI + **OR-Tools CP-SAT** | Constraint optimisation for generating whole timetables — see [`docs/python-solver-service.md`](docs/python-solver-service.md) |

### Why not Python for everything, or TypeScript for everything?

Panelo mandates React/Next.js, so the frontend is TypeScript regardless.
Manual scheduling + clash checks are trivial in TypeScript and deploy as one
Vercel project. *Generating* a clash-free timetable for a whole school is a
hard optimisation problem where OR-Tools CP-SAT (Python) is the strongest
open tool — so it becomes a small CPU-bound service later, called by the
Next.js API, instead of forcing two languages and two deploys on day one.

## API

| Route | Purpose |
|---|---|
| `GET /api/health` | Liveness + active storage backend |
| `GET /api/events?kind=teaching\|exam\|meeting\|other` | List scheduled items |
| `POST /api/events` | Create a lesson/exam — `409` with clashes if teacher/room/class is busy |
| `POST /api/scheduling/clash-check` | Dry-run clash detection for a candidate event |
| `GET /api/catalog` | Teachers, rooms and class groups |

Clash rules live in one tested place: `lib/scheduling/clash.ts`.
Current storage is an in-memory demo store (`lib/scheduling/store.ts`) so the
public deployment works without a database; `/api/health` reports
`"storage": "memory-demo"` until Postgres is wired (the Prisma schema is
ready — see below).

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

## Wire up Postgres (Neon/Supabase)

1. Create a Postgres database and copy its connection string.
2. `cp .env.example .env.local` and set `DATABASE_URL=...`.
3. `npx prisma migrate dev --name init`
4. Point `lib/scheduling/store.ts` at Prisma queries (the models mirror the
   in-memory types one-to-one) and `/api/health` will report `"postgres"`.

## Roadmap

- [x] Panelo schedule board, re-skinned for schools (teaching + exams)
- [x] Clash-checked scheduling API (teacher / room / class group)
- [x] Postgres schema (Prisma): schools, terms, teachers, rooms, classes, events
- [ ] Persist events in Postgres; auth + roles (admin, teacher, student views)
- [ ] Python OR-Tools solver service: generate & repair whole timetables
- [ ] Imports (CSV/Excel class lists), iCal/Google Calendar export, print views

Design credit: [Panelo UI](https://paneloui.com) `dashboard-pages-13` (MIT).
