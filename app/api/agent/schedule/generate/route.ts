import { NextResponse } from "next/server";
import { z } from "zod";
import { authenticateAgent, hasScope } from "@/lib/scheduling/agent-clients";
import { SolverInfeasibleError, SolverNotConfiguredError, generateScheduleProposal } from "@/lib/scheduling/solver";

const schema = z.object({
  weekStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "weekStart must be YYYY-MM-DD")
    .optional(),
});

/** Solver calls can take up to their own time limit plus overhead. */
export const maxDuration = 120;

/**
 * POST /api/agent/schedule/generate { weekStart? }
 * Asks the solver service for a week of placements and records the result
 * as one proposed batch for human approval. Dashboard calls need no agent
 * headers (coordinator session); agents need propose scope.
 */
export async function POST(request: Request) {
  let actorName = "Cion AI";
  if (request.headers.get("x-agent-key") || request.headers.get("x-agent-secret")) {
    const agent = await authenticateAgent(request);
    if (!agent) return NextResponse.json({ error: "Agent authentication failed." }, { status: 401 });
    if (!hasScope(agent, "propose")) {
      return NextResponse.json({ error: `Agent "${agent.name}" does not have the propose scope.` }, { status: 403 });
    }
    actorName = agent.name;
  }

  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid weekStart", issues: parsed.error.issues }, { status: 400 });
  }

  try {
    const activity = await generateScheduleProposal(actorName, parsed.data.weekStart);
    return NextResponse.json({ activity }, { status: 201 });
  } catch (error) {
    if (error instanceof SolverNotConfiguredError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    if (error instanceof SolverInfeasibleError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Schedule generation failed." }, { status: 502 });
  }
}
