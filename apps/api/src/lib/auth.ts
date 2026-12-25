import type { FastifyReply, FastifyRequest } from "fastify";
import { and, eq, gt } from "drizzle-orm";
import { db } from "../db/index.js";
import { verifaiSessions, verifaiUsers } from "../db/schema.js";
import { sha256Hex } from "./crypto.js";

export const SESSION_COOKIE_NAME = "verifai_session";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  stellarAddress: string | null;
  smartAccountId: string | null;
  defaultRole: string;
}

export async function getAuthenticatedUser(
  request: FastifyRequest
): Promise<AuthenticatedUser | null> {
  const cookieToken = request.cookies?.[SESSION_COOKIE_NAME];
  const authHeader = request.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
  const rawToken = cookieToken || bearerToken;

  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);
  const rows = await db
    .select({
      id: verifaiUsers.id,
      email: verifaiUsers.email,
      name: verifaiUsers.name,
      stellarAddress: verifaiUsers.stellarAddress,
      smartAccountId: verifaiUsers.smartAccountId,
      defaultRole: verifaiUsers.defaultRole,
    })
    .from(verifaiSessions)
    .innerJoin(verifaiUsers, eq(verifaiSessions.userId, verifaiUsers.id))
    .where(and(eq(verifaiSessions.tokenHash, tokenHash), gt(verifaiSessions.expiresAt, new Date())))
    .limit(1);

  return rows[0] ?? null;
}

export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<AuthenticatedUser | null> {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    await reply.code(401).send({ error: "Unauthorized" });
    return null;
  }
  return user;
}
