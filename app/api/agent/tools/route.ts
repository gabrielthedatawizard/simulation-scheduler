import { NextResponse } from "next/server";
import { agentToolSchema, runToolAudited } from "@/lib/scheduling/agent";

/**
 * POST /api/agent/tools { tool: "summarize-today" | "find-clashes" }
 * Read-only agent tools. Safe to call from the dashboard panel; every run
 * is written to the audit trail as Cion AI activity.
 */
export async function POST(request: Request) {
  const parsed = agentToolSchema.safeParse((await request.json().catch(() => null))?.tool);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid tool. Expected summarize-today or find-clashes." }, { status: 400 });
  }
  const { result, activity } = await runToolAudited(parsed.data);
  return NextResponse.json({ result, activity });
}
