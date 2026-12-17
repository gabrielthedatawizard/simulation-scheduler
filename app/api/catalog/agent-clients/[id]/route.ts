import { NextResponse } from "next/server";
import { listAgentClients, revokeAgentClient } from "@/lib/scheduling/agent-clients";
import { logActivity } from "@/lib/scheduling/repository";

/** DELETE /api/catalog/agent-clients/:id: revoke an agent key immediately. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const before = (await listAgentClients()).find((c) => c.id === id);
  const ok = await revokeAgentClient(id);
  if (!ok) return NextResponse.json({ error: "Agent client not found." }, { status: 404 });
  await logActivity({
    actorType: "HUMAN",
    actorName: "Coordinator (dashboard)",
    action: "REVOKE_AGENT_CLIENT",
    entityType: "AgentClient",
    entityId: id,
    summary: `Revoked agent client "${before?.name ?? id}".`,
    status: "EXECUTED",
  }).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
