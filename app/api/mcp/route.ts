import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { authenticateAgent, hasScope, type AgentScope, type AuthenticatedAgent } from "@/lib/scheduling/agent-clients";
import { proposeAction, runToolAudited } from "@/lib/scheduling/agent";
import { SolverInfeasibleError, SolverNotConfiguredError, generateScheduleProposal } from "@/lib/scheduling/solver";
import { getActivityById, getAgentStats, getCatalog, getTermConfig, listActivity, listAvailability, listRequirements, querySchedule } from "@/lib/scheduling/repository";
import { eventInputSchema, scheduleScopeSchema } from "@/lib/scheduling/validation";

/**
 * MCP endpoint for external agents (stateless streamable HTTP).
 *
 * Connect an MCP client with the `x-agent-key` header (per-agent key from
 * Manage > Agents) or the legacy `x-agent-secret`. Read tools need the read
 * scope. Proposal tools need propose and never execute directly: they
 * create PROPOSED audit entries that a human approves in the Cion panel.
 * Agents can poll get_proposal to learn the decision outcome.
 */

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const textResult = (text: string, isError = false): ToolResult => ({
  content: [{ type: "text", text }],
  ...(isError ? { isError: true } : {}),
});

const denied = (agent: AuthenticatedAgent, scope: AgentScope): ToolResult | null =>
  hasScope(agent, scope) ? null : textResult(`Missing scope: agent "${agent.name}" needs the ${scope} scope for this tool.`, true);

function createMcpServer(agent: AuthenticatedAgent): McpServer {
  const server = new McpServer({ name: "simschedule", version: "1.0.0" });

  server.registerTool(
    "summarize_today",
    {
      title: "Summarize a date scope",
      description: "Summarize one date scope: totals, exams, in-progress items, and problems. Pass date (YYYY-MM-DD) or mode; with no scope it defaults to today (UTC) and honestly falls back to the latest scheduled day, saying so in the result.",
      inputSchema: scheduleScopeSchema,
    },
    async (options) => {
      const deniedResult = denied(agent, "read");
      if (deniedResult) return deniedResult;
      const { result } = await runToolAudited("summarize-today", agent.name, options);
      return textResult(result.text);
    }
  );

  server.registerTool(
    "find_clashes",
    { title: "Find clashes", description: "Scan a schedule scope for double-booked teachers, rooms, or classes. Defaults to all events.", inputSchema: scheduleScopeSchema },
    async (options) => {
      const deniedResult = denied(agent, "read");
      if (deniedResult) return deniedResult;
      const { result } = await runToolAudited("find-clashes", agent.name, options);
      return textResult(result.text);
    }
  );

  server.registerTool(
    "get_schedule",
    {
      title: "Get scoped schedule",
      description: "Retrieve events for an explicit scope: mode today|date|week|range|term|latest-day|all, optional date/from/to, and teacherId, classGroupId, roomId, subject, kind filters. Returns scope metadata, available dates, and matching events with ids.",
      inputSchema: scheduleScopeSchema,
    },
    async (options) => {
      const deniedResult = denied(agent, "read");
      if (deniedResult) return deniedResult;
      const { result } = await runToolAudited("get-schedule", agent.name, options);
      return textResult(JSON.stringify(result.data, null, 2));
    }
  );

  server.registerTool(
    "analyze_schedule",
    {
      title: "Analyze schedule",
      description: "Deterministic analysis of a scoped timetable: overlaps, teacher and class workload, idle gaps, room utilization, subject distribution, day distribution, violations, and evidence-based recommendations. Defaults to the week of the given date, falling back to the latest scheduled day with an explicit note.",
      inputSchema: scheduleScopeSchema,
    },
    async (options) => {
      const deniedResult = denied(agent, "read");
      if (deniedResult) return deniedResult;
      const { result } = await runToolAudited("analyze-schedule", agent.name, options);
      return textResult(result.text);
    }
  );

  server.registerTool(
    "list_teachers",
    { title: "List teachers", description: "List registered teachers with department and home block.", inputSchema: z.object({}) },
    async () => {
      const deniedResult = denied(agent, "read");
      if (deniedResult) return deniedResult;
      const catalog = await getCatalog();
      return textResult(JSON.stringify(catalog.teachers, null, 2));
    }
  );

  server.registerTool(
    "list_lessons",
    {
      title: "List lessons",
      description: "List scheduled lessons and exams for a scope (mode, date, range, or filters including kind). Returns scope metadata plus events.",
      inputSchema: scheduleScopeSchema,
    },
    async (options) => {
      const deniedResult = denied(agent, "read");
      if (deniedResult) return deniedResult;
      const queried = await querySchedule(options);
      return textResult(JSON.stringify({ scope: queried.scope, total: queried.total, events: queried.events, availableDates: queried.availableDates }, null, 2));
    }
  );

  server.registerTool(
    "propose_lesson",
    {
      title: "Propose a lesson or exam",
      description:
        "Propose creating a scheduled lesson or exam for human approval. Nothing is created until a person approves the proposal in the dashboard. Fields: kind, title, subject, teacherId, roomId, classGroupId, start, end (ISO datetimes). Use list_teachers and list_lessons context first.",
      inputSchema: eventInputSchema,
    },
    async (event) => {
      const deniedResult = denied(agent, "propose");
      if (deniedResult) return deniedResult;
      const activity = await proposeAction({ type: "CREATE_EVENT", event }, agent.name);
      return textResult(
        `Proposal recorded. ${activity.summary} Status: PROPOSED. A human must approve it in the Cion panel. Proposal id: ${activity.id}`
      );
    }
  );

  server.registerTool(
    "propose_teacher",
    {
      title: "Propose registering a teacher",
      description: "Propose registering a new teacher (name, department, optional homeBlock) for human approval.",
      inputSchema: z.object({
        name: z.string().min(1),
        department: z.string().min(1),
        homeBlock: z.string().optional(),
      }),
    },
    async ({ name, department, homeBlock }) => {
      const deniedResult = denied(agent, "propose");
      if (deniedResult) return deniedResult;
      const activity = await proposeAction(
        { type: "CREATE_TEACHER", teacher: { name, department, homeBlock: homeBlock ?? "Main Block" } },
        agent.name
      );
      return textResult(
        `Proposal recorded. ${activity.summary} Status: PROPOSED. A human must approve it in the Cion panel. Proposal id: ${activity.id}`
      );
    }
  );

  server.registerTool(
    "propose_delete_lesson",
    {
      title: "Propose deleting a lesson",
      description: "Propose deleting a scheduled lesson or exam by id, for human approval.",
      inputSchema: z.object({ eventId: z.string().min(1) }),
    },
    async ({ eventId }) => {
      const deniedResult = denied(agent, "propose");
      if (deniedResult) return deniedResult;
      const activity = await proposeAction({ type: "DELETE_EVENT", eventId }, agent.name);
      return textResult(
        `Proposal recorded. ${activity.summary} Status: PROPOSED. A human must approve it in the Cion panel. Proposal id: ${activity.id}`
      );
    }
  );

  server.registerTool(
    "find_duplicates",
    { title: "Find duplicates", description: "Scan the catalog for repeated teacher, room, class, or subject names (case-insensitive).", inputSchema: z.object({}) },
    async () => {
      const deniedResult = denied(agent, "read");
      if (deniedResult) return deniedResult;
      const { result } = await runToolAudited("find-duplicates", agent.name);
      return textResult(result.text);
    }
  );

  server.registerTool(
    "propose_delete_teacher",
    {
      title: "Propose deleting a teacher",
      description: "Propose deleting a teacher by id, for human approval. Fails safely at execution if the teacher still has scheduled lessons.",
      inputSchema: z.object({ teacherId: z.string().min(1) }),
    },
    async ({ teacherId }) => {
      const deniedResult = denied(agent, "propose");
      if (deniedResult) return deniedResult;
      const activity = await proposeAction({ type: "DELETE_TEACHER", teacherId }, agent.name);
      return textResult(
        `Proposal recorded. ${activity.summary} Status: PROPOSED. A human must approve it in the Cion panel. Proposal id: ${activity.id}`
      );
    }
  );

  server.registerTool(
    "get_agent_stats",
    { title: "Get agent reliability stats", description: "Honest success and failure counts per agent, computed from the audit trail.", inputSchema: z.object({}) },
    async () => {
      const deniedResult = denied(agent, "read");
      if (deniedResult) return deniedResult;
      return textResult(JSON.stringify(await getAgentStats(), null, 2));
    }
  );

  server.registerTool(
    "list_requirements",
    { title: "List schedule inputs", description: "List term day config, lesson requirements, and teacher availability used by the solver.", inputSchema: z.object({}) },
    async () => {
      const deniedResult = denied(agent, "read");
      if (deniedResult) return deniedResult;
      const [termConfig, requirements, availability] = await Promise.all([getTermConfig(), listRequirements(), listAvailability()]);
      return textResult(JSON.stringify({ termConfig, requirements, availability }, null, 2));
    }
  );

  server.registerTool(
    "generate_schedule",
    {
      title: "Generate week schedule",
      description: "Ask the OR-Tools solver to place one week of lessons from the stored requirements. The result becomes one batch proposal awaiting human approval; nothing is saved until approved. Optional weekStart as YYYY-MM-DD.",
      inputSchema: z.object({ weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
    },
    async ({ weekStart }) => {
      const deniedResult = denied(agent, "propose");
      if (deniedResult) return deniedResult;
      try {
        const activity = await generateScheduleProposal(agent.name, weekStart);
        return textResult(`Proposal recorded. ${activity.summary} Status: PROPOSED. A human must approve it in the Cion panel. Proposal id: ${activity.id}`);
      } catch (error) {
        if (error instanceof SolverNotConfiguredError || error instanceof SolverInfeasibleError) {
          return textResult(error.message, true);
        }
        return textResult(error instanceof Error ? error.message : "Schedule generation failed.", true);
      }
    }
  );

  server.registerTool(
    "list_activity",
    { title: "List activity", description: "List recent human and agent activity with statuses, newest first.", inputSchema: z.object({ limit: z.number().int().positive().max(100).optional() }) },
    async ({ limit }) => {
      const deniedResult = denied(agent, "read");
      if (deniedResult) return deniedResult;
      const activity = await listActivity(limit ?? 20);
      return textResult(JSON.stringify(activity, null, 2));
    }
  );

  server.registerTool(
    "get_proposal",
    { title: "Get proposal status", description: "Check whether a proposal is still PROPOSED or was approved, rejected, executed, or failed.", inputSchema: z.object({ id: z.string().min(1) }) },
    async ({ id }) => {
      const deniedResult = denied(agent, "read");
      if (deniedResult) return deniedResult;
      const entry = await getActivityById(id);
      if (!entry) return textResult(`No activity entry with id ${id}.`, true);
      return textResult(JSON.stringify(entry, null, 2));
    }
  );

  return server;
}

async function handle(request: Request): Promise<Response> {
  const agent = await authenticateAgent(request);
  if (!agent) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized. Send x-agent-key or x-agent-secret header." } },
      { status: 401 }
    );
  }
  const server = createMcpServer(agent);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await server.connect(transport);
  return transport.handleRequest(request);
}

export async function POST(request: Request): Promise<Response> {
  return handle(request);
}

export async function GET(request: Request): Promise<Response> {
  return handle(request);
}

export async function DELETE(request: Request): Promise<Response> {
  return handle(request);
}
