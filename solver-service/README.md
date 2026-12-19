# SimSchedule solver service

Python FastAPI service that places a week of lessons with OR-Tools CP-SAT.
It is deliberately separate from the Next.js app: solving is CPU-heavy and
long-running, so it should not run inside serverless request handlers.

## Run locally

```bash
python -m venv .venv
.venv\Scripts\activate        (Windows) or source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --port 8000
```

Endpoints:

- `GET /health` returns solver status.
- `POST /solver/generate` accepts the scoped dataset described in
  `docs/python-solver-service.md` and returns candidate events or an
  infeasible message. Set `SOLVER_SECRET` and send it as the
  `x-solver-secret` header when deployed.

## Next.js wiring

Set these environment variables in Vercel (and locally in `.env`):

- `SOLVER_URL`: base URL of this service, for example `https://your-solver.example.com`
- `SOLVER_SECRET`: shared secret matching the service environment

Generation then flows through the normal safety path: solver output becomes
a single `CREATE_EVENTS` proposal, passes the clash check, waits for human
approval in the Cion panel, executes atomically, and is verified against
the schedule. Triggers: the Generate week schedule button in the Cion
panel, the `generate_schedule` chat tool, MCP `generate_schedule`, or
`POST /api/agent/schedule/generate`.

## Deploy targets

Any container host works (Render, Fly.io, Railway, Cloud Run). Start
command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT` with
`SOLVER_SECRET` set in the host environment.
