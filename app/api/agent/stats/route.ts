import { NextResponse } from "next/server";
import { getAgentStats } from "@/lib/scheduling/repository";

/** GET /api/agent/stats: honest agent reliability numbers computed from the audit trail. */
export async function GET() {
  return NextResponse.json({ stats: await getAgentStats() });
}
