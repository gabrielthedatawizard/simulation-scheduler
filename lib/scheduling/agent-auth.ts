import { timingSafeEqual } from "node:crypto";

/**
 * Agent authentication for state-changing agent endpoints.
 *
 * External agents (Cion AI) must send the shared secret in the
 * `x-agent-secret` header. The secret lives only in `.env` locally and in
 * encrypted Vercel environment variables. When AGENT_SECRET is not
 * configured the endpoints fail closed (401), so a deployment without a
 * secret can never accept agent proposals.
 */
export function isAgentAuthorized(request: Request): boolean {
  const secret = process.env.AGENT_SECRET;
  if (!secret) return false;
  const provided = request.headers.get("x-agent-secret") ?? "";
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
