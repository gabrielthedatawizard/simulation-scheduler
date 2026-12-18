import { NextResponse } from "next/server";
import { z } from "zod";
import { agentToolSchema, runToolAudited } from "@/lib/scheduling/agent";
import { scheduleScopeSchema } from "@/lib/scheduling/validation";

const schema = z.object({ tool: agentToolSchema, ...scheduleScopeSchema.shape });

/**
 * POST /api/agent/tools { tool, mode?, date?, from?, to?, teacherId?, ... }
 * Read-only agent tools (summarize, clash scan, duplicate scan, scoped
 * retrieval, schedule analysis). Safe to call from the dashboard panel;
 * every run is written to the audit trail as Cion AI activity.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid tool call. Expected a tool name and optional scope filters.", issues: parsed.error.issues }, { status: 400 });
  }
  const { tool, ...options } = parsed.data;
  const { result, activity } = await runToolAudited(tool, undefined, options);
  return NextResponse.json({ result, activity });
}
