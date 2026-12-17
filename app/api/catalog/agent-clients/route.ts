import { NextResponse } from "next/server";
import { z } from "zod";
import { createAgentClient, listAgentClients, type AgentScope } from "@/lib/scheduling/agent-clients";
import { logActivity } from "@/lib/scheduling/repository";

const schema = z.object({
  name: z.string().trim().min(1).max(120),
  scopes: z.array(z.enum(["read", "propose", "approve"])).min(1),
});

/** GET /api/catalog/agent-clients: registered agents (no key material). */
export async function GET() {
  return NextResponse.json({ clients: await listAgentClients() });
}

/** POST /api/catalog/agent-clients: create an agent key (returned once, hash stored). */
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid agent client", issues: parsed.error.issues }, { status: 400 });
  }
  const { client, key } = await createAgentClient(parsed.data.name, parsed.data.scopes as AgentScope[]);
  await logActivity({
    actorType: "HUMAN",
    actorName: "Coordinator (dashboard)",
    action: "CREATE_AGENT_CLIENT",
    entityType: "AgentClient",
    entityId: client.id,
    summary: `Created agent client "${client.name}" with scopes ${client.scopes.join(", ")}.`,
    status: "EXECUTED",
  }).catch(() => undefined);
  return NextResponse.json({ client, key }, { status: 201 });
}
