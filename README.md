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
| `POST /api/agent/proposals` | Cion AI proposes a change (secret header required, human approval pending) |
| `GET /api/agent/activity` | Human and agent activity trail |
| `POST /api/agent/activity/:id/decide` | Approve or reject a proposal (executes through normal clash rules) |
| `POST /api/agent/tools` | Read-only Cion tools: summarize today, scan for clashes |
| `POST/DELETE /api/catalog/teachers\|rooms\|subjects` | Catalog management used by `/admin` |
| `GET /api/catalog` | Teachers, rooms and class groups |
| `POST /api/catalog/class-groups` | Find a class group by name or create it |

Clash rules live in one tested place: `lib/scheduling/clash.ts`.
Storage is Postgres (Supabase) through the repository layer in
`lib/scheduling/repository.ts`, with indexes on every scheduling query and
database exclusion constraints that block teacher and room double-booking.
Without `DATABASE_URL` the API falls back to an in-memory demo store, and
`/api/health` reports which backend is active. The board loads catalog and
events from the API and falls back to static demo data if the API is empty.

## Cion AI agent

The dashboard is agent-operable in two layers, both recorded in the
`AuditLog` table (Postgres) and shown in the Cion AI panel (sparkle button
in the board header):

1. **UI actions (Panelo agent-kit).** The board registers with the Panelo
   agent bridge (`@panelo/agent-kit`), so an agent session can read the
   dashboard with `snapshot()` and drive real controls with `act()` and
   `query()`, the same callbacks a click uses. Steps marked as needing a
   person surface as an Approve/Decline prompt in the panel. Scripted
   suggestions work without any model. Free-form chat uses the kit route at
   `POST /api/agent` and needs a free Groq key (`GROQ_API_KEY`).
2. **Data actions (server proposals).** Cion proposes creates and deletes
   through `POST /api/agent/proposals` with the `x-agent-secret` header
   (`AGENT_SECRET` env var; unset means proposals are disabled). A proposal
   executes nothing: it is stored as `PROPOSED` with a clash pre-check, and
   only executes when a person approves it in the panel
   (`POST /api/agent/activity/:id/decide`). Execution goes through the same
   repository, clash rules, and database exclusion constraints as manual
   edits. Read-only tools at `POST /api/agent/tools` (summarize, clash scan)
   run immediately and are logged. Human lesson creations from the board are
   logged too.

### Connecting other agents

Any MCP-capable client can work the board through `POST /api/mcp`
(stateless streamable HTTP). Discovery is public at
`GET /api/agent/capabilities`. Example client configuration:

```json
{
  "mcpServers": {
    "simschedule": {
      "url": "https://simulation-scheduler.vercel.app/api/mcp",
      "headers": { "x-agent-key": "PASTE_AGENT_KEY_FROM_MANAGE_AGENTS" }
    }
  }
}
```

Agent identities are managed in Manage > Agents: each client gets its own
key (shown once, stored only as a SHA-256 hash) with scopes. `read` allows
list and summary tools, `propose` allows creating proposals over MCP or
REST, and `approve` additionally allows deciding proposals by API. Keys can
be revoked instantly, and every call is attributed to the client name in
the audit trail. Proposals from any agent still need human approval in the
Cion panel unless the client holds the approve scope. The legacy shared
`AGENT_SECRET` still works and maps to the built-in Cion AI identity with
read and propose scopes.

Tools: `summarize_today`, `find_clashes`, `get_schedule`, `analyze_schedule`,
`list_teachers`, `list_lessons`, `list_activity`, `get_proposal`,
`find_duplicates`, `get_agent_stats`, `propose_lesson`, `propose_teacher`,
`propose_delete_lesson`, `propose_delete_teacher`.

### Data and analytical intelligence

Schedule tools are scoped explicitly instead of assuming "today" means the
whole stored dataset. `get_schedule` retrieves events for a mode (`today`,
`date`, `week`, `range`, `term`, `latest-day`, or `all`), a YYYY-MM-DD date
or range, and optional teacher, class, room, subject, and kind filters,
always returning the resolved scope plus the available scheduled dates.
Dates are UTC calendar dates; a `to` date is inclusive, a `to` datetime is
exclusive. When a today-scoped summary finds no stored events for the
requested date, it falls back to the latest scheduled day and labels that
fallback in the result instead of calling it today. `analyze_schedule`
runs deterministic algorithms over the scoped set: pairwise overlaps,
teacher and class workload, idle gaps, room utilization against the
07:00 to 19:00 school day, subject distribution, day distribution,
timeline density, violations (overlaps, outside hours, long days, long
gaps), and evidence-based recommendations. The model interprets those
findings; it does not recount them. Chat reasoning allows multi-stage
retrieve, analyze, verify, and propose flows within a larger step budget,
and detailed structured answers for analysis questions.

### Supervision and reliability

Agents are supervised by the audit trail, not by trust:

- `GET /api/agent/stats` computes honest success rates from executed versus
  failed agent actions, overall and per agent. The Cion panel shows these
  live under Supervision, including pending counts. Rejections are reported
  separately and do not inflate or deflate the rate.
- Duplicate teacher registrations are rejected with 409 (case-insensitive,
  whitespace-normalized), agent proposals for duplicates carry a warning,
  and executions that would duplicate fail safely. The `find-duplicates`
  read tool (chat, MCP, REST tools) scans the catalog on demand.
- Every approved execution is verified after the fact (event present in the
  schedule, teacher listed or removed in the catalog) and the verification
  result is written to the audit entry. `DELETE_TEACHER` proposals follow
  the same propose, approve, execute, verify lifecycle.

Security notes for this phase: there is no user sign-in yet, so the admin
pages and the dashboard decide endpoint rely on the deployment being treated as
coordinator-only. The agent secret gate, human approval, audit trail, and
database constraints are the control layer until auth lands.

## Printable timetables and management

- `/timetable/class/[id]` and `/timetable/teacher/[id]` render clean,
  print-ready weekly timetables (print button included). Links live on the
  Manage page rows.
- `/admin` manages teachers, rooms, classes, and subjects (add/delete with
  server validation; deletes that would orphan scheduled lessons return 409).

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
- [x] Cion AI agent layer: agent-kit bridge, secret-gated proposals, human approval, audit trail
- [x] Printable class/teacher timetables and catalog management screens
- [ ] Auth + roles (admin, teacher, student views)
- [x] Python OR-Tools solver service code (`solver-service/`): CP-SAT placement of scoped requirements, wired into chat, MCP, panel, and REST generation as one approval-gated batch proposal
- [ ] Deploy the solver service (Render/Fly/Railway) and set `SOLVER_URL`; add repair mode for existing timetables
- [ ] Imports (CSV/Excel class lists), iCal/Google Calendar export, print views

Design credit: [Panelo UI](https://paneloui.com) `dashboard-pages-13` (MIT).
