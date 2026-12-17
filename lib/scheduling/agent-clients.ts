import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getStorageBackend } from "./repository";

/**
 * Per-agent identities for external agents (MCP, REST, or future clients).
 *
 * Each registered agent gets its own key once at creation; only the SHA-256
 * hash is stored. Keys carry scopes (read, propose, approve) and can be
 * revoked from the Manage page. The legacy shared AGENT_SECRET still works
 * and maps to the built-in "Cion AI" identity with read+propose scopes, so
 * existing Cion connections keep working during the transition.
 */

export type AgentScope = "read" | "propose" | "approve";

export interface AgentClientPublic {
  id: string;
  name: string;
  scopes: AgentScope[];
  revokedAt?: string;
  lastUsedAt?: string;
  createdAt: string;
}

export interface AuthenticatedAgent {
  id: string;
  name: string;
  scopes: AgentScope[];
}

interface StoredClient {
  id: string;
  name: string;
  keyHash: string;
  scopes: string[];
  revokedAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
}

const VALID_SCOPES: AgentScope[] = ["read", "propose", "approve"];

// Memory fallback (no DATABASE_URL): module-level store, resets on restart.
const memoryClients: StoredClient[] = [];

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

function toPublic(client: StoredClient): AgentClientPublic {
  return {
    id: client.id,
    name: client.name,
    scopes: client.scopes.filter((s): s is AgentScope => VALID_SCOPES.includes(s as AgentScope)),
    revokedAt: client.revokedAt?.toISOString(),
    lastUsedAt: client.lastUsedAt?.toISOString(),
    createdAt: client.createdAt.toISOString(),
  };
}

export async function listAgentClients(): Promise<AgentClientPublic[]> {
  if (getStorageBackend() === "postgres") {
    const rows = await prisma.agentClient.findMany({ orderBy: { createdAt: "desc" } });
    return rows.map(toPublic);
  }
  return [...memoryClients].reverse().map(toPublic);
}

export async function createAgentClient(
  name: string,
  scopes: AgentScope[]
): Promise<{ client: AgentClientPublic; key: string }> {
  const key = `sk_agent_${randomBytes(32).toString("base64url")}`;
  const keyHash = hashKey(key);
  if (getStorageBackend() === "postgres") {
    const row = await prisma.agentClient.create({ data: { name, keyHash, scopes } });
    return { client: toPublic(row), key };
  }
  const stored: StoredClient = {
    id: `ac-${Date.now().toString(36)}`,
    name,
    keyHash,
    scopes,
    revokedAt: null,
    lastUsedAt: null,
    createdAt: new Date(),
  };
  memoryClients.push(stored);
  return { client: toPublic(stored), key };
}

export async function revokeAgentClient(id: string): Promise<boolean> {
  if (getStorageBackend() === "postgres") {
    try {
      await prisma.agentClient.update({ where: { id }, data: { revokedAt: new Date() } });
      return true;
    } catch {
      return false;
    }
  }
  const client = memoryClients.find((c) => c.id === id);
  if (!client) return false;
  client.revokedAt = new Date();
  return true;
}

function secretsEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Authenticate an incoming agent request.
 * Accepts `x-agent-key` (per-client key) or the legacy `x-agent-secret`
 * shared secret (mapped to the Cion AI identity). Returns null when the
 * request is unauthenticated, revoked, or no credential is configured.
 */
export async function authenticateAgent(request: Request): Promise<AuthenticatedAgent | null> {
  const legacySecret = process.env.AGENT_SECRET;
  const providedSecret = request.headers.get("x-agent-secret");
  if (legacySecret && providedSecret && secretsEqual(providedSecret, legacySecret)) {
    return { id: "legacy-cion", name: "Cion AI", scopes: ["read", "propose"] };
  }

  const key = request.headers.get("x-agent-key");
  if (!key) return null;
  const keyHash = hashKey(key);

  if (getStorageBackend() === "postgres") {
    const client = await prisma.agentClient.findUnique({ where: { keyHash } });
    if (!client || client.revokedAt) return null;
    void prisma.agentClient
      .update({ where: { id: client.id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
    return {
      id: client.id,
      name: client.name,
      scopes: client.scopes.filter((s): s is AgentScope => VALID_SCOPES.includes(s as AgentScope)),
    };
  }

  const client = memoryClients.find((c) => c.keyHash === keyHash && !c.revokedAt);
  if (!client) return null;
  client.lastUsedAt = new Date();
  return {
    id: client.id,
    name: client.name,
    scopes: client.scopes.filter((s): s is AgentScope => VALID_SCOPES.includes(s as AgentScope)),
  };
}

export function hasScope(agent: AuthenticatedAgent, scope: AgentScope): boolean {
  return agent.scopes.includes(scope);
}
