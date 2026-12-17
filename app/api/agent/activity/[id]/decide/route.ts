import { NextResponse } from "next/server";
import { z } from "zod";
import { authenticateAgent, hasScope } from "@/lib/scheduling/agent-clients";
import { decideProposal, ProposalError } from "@/lib/scheduling/agent";

const schema = z.object({
  decision: z.enum(["approve", "reject"]),
  decidedBy: z.string().trim().min(1).max(120).optional(),
});

/**
 * POST /api/agent/activity/:id/decide { decision, decidedBy? }
 * Human control gate: approving executes the proposed action through the
 * normal repository (clash rules and database constraints still apply).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid decision", issues: parsed.error.issues }, { status: 400 });
  }
  // Agents may decide only with the approve scope. Dashboard calls (no agent
  // headers) are the human coordinator path in this demo phase.
  let decidedBy = parsed.data.decidedBy;
  if (request.headers.get("x-agent-key") || request.headers.get("x-agent-secret")) {
    const agent = await authenticateAgent(request);
    if (!agent) return NextResponse.json({ error: "Agent authentication failed." }, { status: 401 });
    if (!hasScope(agent, "approve")) {
      return NextResponse.json({ error: `Agent "${agent.name}" does not have the approve scope.` }, { status: 403 });
    }
    decidedBy = agent.name;
  }
  try {
    const activity = await decideProposal(id, parsed.data.decision, decidedBy);
    return NextResponse.json({ activity });
  } catch (error) {
    if (error instanceof ProposalError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Could not record the decision." }, { status: 500 });
  }
}
