import { NextResponse } from "next/server";

/**
 * GET /api/agent/capabilities
 * Public machine-readable manifest so any agent framework can discover
 * how to connect, authenticate, and which tools exist. Contains no secrets.
 */
export function GET() {
  return NextResponse.json({
    service: "SimSchedule Agent API",
    version: "1.0.0",
    transports: {
      mcp: {
        endpoint: "/api/mcp",
        protocol: "Model Context Protocol, streamable HTTP, stateless",
        authentication: "x-agent-key header (per-agent key) or legacy x-agent-secret",
      },
      rest: {
        proposals: "POST /api/agent/proposals",
        activity: "GET /api/agent/activity?limit=30",
        decide: "POST /api/agent/activity/:id/decide",
        tools: "POST /api/agent/tools",
        stats: "GET /api/agent/stats",
        generateSchedule: "POST /api/agent/schedule/generate",
      },
      browserBridge: {
        description:
          "When the dashboard page is open, the Panelo UI-SDK agent bridge exposes snapshot/act/query for browser agents (including WebMCP tool registration).",
      },
    },
    authentication: {
      headers: ["x-agent-key", "x-agent-secret (legacy shared secret)"],
      scopes: ["read", "propose", "approve"],
      note: "Keys are created and revoked in Manage > Agents. Only key hashes are stored.",
    },
    approvalFlow: [
      "Agent calls a propose tool or POST /api/agent/proposals.",
      "The proposal is stored as PROPOSED with a clash pre-check in its summary.",
      "A human approves or rejects in the Cion panel on the dashboard.",
      "Approved proposals execute through the same clash rules and database constraints as manual edits.",
      "The agent polls get_proposal, GET /api/agent/activity, or waits for the dashboard outcome message.",
    ],
    tools: [
      { name: "summarize_today", scope: "read" },
      { name: "find_clashes", scope: "read" },
      { name: "get_schedule", scope: "read" },
      { name: "analyze_schedule", scope: "read" },
      { name: "list_teachers", scope: "read" },
      { name: "list_lessons", scope: "read" },
      { name: "list_activity", scope: "read" },
      { name: "get_proposal", scope: "read" },
      { name: "find_duplicates", scope: "read" },
      { name: "get_agent_stats", scope: "read" },
      { name: "list_requirements", scope: "read" },
      { name: "generate_schedule", scope: "propose" },
      { name: "propose_lesson", scope: "propose" },
      { name: "propose_teacher", scope: "propose" },
      { name: "propose_delete_lesson", scope: "propose" },
      { name: "propose_delete_teacher", scope: "propose" },
    ],
  });
}
