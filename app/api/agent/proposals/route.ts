import { NextResponse } from "next/server";
import { authenticateAgent, hasScope } from "@/lib/scheduling/agent-clients";
import { agentActionSchema, proposeAction } from "@/lib/scheduling/agent";

/**
 * POST /api/agent/proposals  (headers: x-agent-key, or legacy x-agent-secret)
 * An external agent proposes a state-changing action under its own identity
 * and scopes. Nothing executes here: the proposal is stored as PROPOSED
 * for human approval in the dashboard.
 */
export async function POST(request: Request) {
  const agent = await authenticateAgent(request);
  if (!agent) {
    return NextResponse.json(
      { error: "Agent authentication required. Send x-agent-key (per-agent key) or the legacy x-agent-secret." },
      { status: 401 }
    );
  }
  if (!hasScope(agent, "propose")) {
    return NextResponse.json({ error: `Agent "${agent.name}" does not have the propose scope.` }, { status: 403 });
  }
  const parsed = agentActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid agent action", issues: parsed.error.issues }, { status: 400 });
  }
  const activity = await proposeAction(parsed.data, agent.name);
  return NextResponse.json({ activity }, { status: 201 });
}
