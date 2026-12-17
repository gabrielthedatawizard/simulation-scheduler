import { NextResponse } from "next/server";
import { isAgentAuthorized } from "@/lib/scheduling/agent-auth";
import { agentActionSchema, proposeAction } from "@/lib/scheduling/agent";

/**
 * POST /api/agent/proposals  (header: x-agent-secret)
 * Cion AI proposes a state-changing action. Nothing executes here:
 * the proposal is stored as PROPOSED for human approval in the dashboard.
 */
export async function POST(request: Request) {
  if (!isAgentAuthorized(request)) {
    return NextResponse.json(
      { error: "Agent authentication required. Send the x-agent-secret header (see AGENT_SECRET)." },
      { status: 401 }
    );
  }
  const parsed = agentActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid agent action", issues: parsed.error.issues }, { status: 400 });
  }
  const activity = await proposeAction(parsed.data);
  return NextResponse.json({ activity }, { status: 201 });
}
