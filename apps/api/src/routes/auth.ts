import type { FastifyInstance } from "fastify";
import { eq, or } from "drizzle-orm";
import { z } from "zod";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { verifaiSessions, verifaiUsers } from "../db/schema.js";
import { getAuthenticatedUser, requireAuth, SESSION_COOKIE_NAME } from "../lib/auth.js";
import {
  generateSessionToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from "../lib/crypto.js";

const stellarAddressSchema = z
  .string()
  .trim()
  .regex(/^G[A-Z2-7]{55}$/, "Invalid Stellar public key (must start with G, 56 chars)");

const smartAccountSchema = z
  .string()
  .trim()
  .regex(/^C[A-Z2-7]{55}$/, "Invalid Soroban smart account ID (must start with C, 56 chars)");

const passkeyRegisterSchema = z.object({
  email: z.string().email().max(255).transform((v) => v.trim().toLowerCase()),
  name: z.string().min(1).max(120).trim(),
  defaultRole: z.enum(["business", "worker"]).optional().default("worker"),
  smartAccountId: smartAccountSchema,
  credentialId: z.string().min(8).max(512).trim(),
  stellarAddress: stellarAddressSchema.optional(),
});

const passkeyLoginSchema = z.object({
  smartAccountId: smartAccountSchema,
  credentialId: z.string().min(8).max(512).trim(),
  email: z
    .string()
    .email()
    .max(255)
    .transform((v) => v.trim().toLowerCase())
    .optional(),
});

const signupSchema = z.object({
  email: z.string().email().max(255).transform((v) => v.trim().toLowerCase()),
  name: z.string().min(1).max(120).trim(),
  password: z.string().min(8).max(128),
  defaultRole: z.enum(["business", "worker"]).optional().default("worker"),
  stellarAddress: stellarAddressSchema.optional(),
  smartAccountId: smartAccountSchema.optional(),
});

const loginSchema = z.object({
  email: z.string().email().max(255).transform((v) => v.trim().toLowerCase()),
  password: z.string().min(1).max(128),
});

const walletSchema = z
  .object({
    stellarAddress: stellarAddressSchema.optional(),
    smartAccountId: smartAccountSchema.optional(),
  })
  .refine((v) => Boolean(v.stellarAddress || v.smartAccountId), {
    message: "Provide stellarAddress or smartAccountId",
  });

const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function cookieOptions() {
  const isProd = config.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: (isProd ? "none" : "lax") as "none" | "lax",
    path: "/",
    ...(config.COOKIE_DOMAIN ? { domain: config.COOKIE_DOMAIN } : {}),
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/auth/passkey/register", async (request, reply) => {
    const parsed = passkeyRegisterSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid passkey registration payload", details: parsed.error.flatten() });
    }

    const { email, name, defaultRole, smartAccountId, credentialId, stellarAddress } = parsed.data;

    const existing = await db
      .select()
      .from(verifaiUsers)
      .where(
        or(
          eq(verifaiUsers.email, email),
          eq(verifaiUsers.smartAccountId, smartAccountId)
        )
      )
      .limit(1);

    let userRecord;
    if (existing.length > 0) {
      const target = existing[0];
      const [updated] = await db
        .update(verifaiUsers)
        .set({
          name,
          defaultRole,
          smartAccountId,
          passkeyCredentialId: credentialId,
          ...(stellarAddress ? { stellarAddress } : {}),
        })
        .where(eq(verifaiUsers.id, target.id))
        .returning({
          id: verifaiUsers.id,
          email: verifaiUsers.email,
          name: verifaiUsers.name,
          stellarAddress: verifaiUsers.stellarAddress,
          smartAccountId: verifaiUsers.smartAccountId,
          defaultRole: verifaiUsers.defaultRole,
        });
      userRecord = updated;
    } else {
      const [created] = await db
        .insert(verifaiUsers)
        .values({
          email,
          name,
          passwordHash: null,
          defaultRole,
          smartAccountId,
          passkeyCredentialId: credentialId,
          stellarAddress: stellarAddress ?? null,
        })
        .returning({
          id: verifaiUsers.id,
          email: verifaiUsers.email,
          name: verifaiUsers.name,
          stellarAddress: verifaiUsers.stellarAddress,
          smartAccountId: verifaiUsers.smartAccountId,
          defaultRole: verifaiUsers.defaultRole,
        });
      userRecord = created;
    }

    const token = generateSessionToken();
    await db.insert(verifaiSessions).values({
      userId: userRecord.id,
      tokenHash: sha256Hex(token),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });

    reply.setCookie(SESSION_COOKIE_NAME, token, cookieOptions());
    return reply.code(201).send({ user: userRecord, token });
  });

  app.post("/v1/auth/passkey/login", async (request, reply) => {
    const parsed = passkeyLoginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid passkey login payload" });
    }

    const { smartAccountId, credentialId, email } = parsed.data;
    let [user] = await db
      .select()
      .from(verifaiUsers)
      .where(
        or(
          eq(verifaiUsers.smartAccountId, smartAccountId),
          eq(verifaiUsers.passkeyCredentialId, credentialId)
        )
      )
      .limit(1);

    if (!user && email) {
      const [byEmail] = await db
        .select()
        .from(verifaiUsers)
        .where(eq(verifaiUsers.email, email))
        .limit(1);
      if (byEmail) {
        const [linked] = await db
          .update(verifaiUsers)
          .set({ smartAccountId, passkeyCredentialId: credentialId })
          .where(eq(verifaiUsers.id, byEmail.id))
          .returning();
        user = linked;
      }
    }

    if (!user) {
      return reply.code(404).send({
        error: "No Verifai account found for this Passkey Smart Account. Create an account with your email first.",
      });
    }

    const token = generateSessionToken();
    await db.insert(verifaiSessions).values({
      userId: user.id,
      tokenHash: sha256Hex(token),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });

    reply.setCookie(SESSION_COOKIE_NAME, token, cookieOptions());
    return reply.send({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        stellarAddress: user.stellarAddress,
        smartAccountId: user.smartAccountId,
        defaultRole: user.defaultRole,
      },
      token,
    });
  });

  app.post("/v1/auth/signup", async (request, reply) => {
    const parsed = signupSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Invalid signup payload", details: parsed.error.flatten() });
    }

    const { email, name, password, defaultRole, stellarAddress, smartAccountId } = parsed.data;
    const existing = await db
      .select({ id: verifaiUsers.id })
      .from(verifaiUsers)
      .where(eq(verifaiUsers.email, email))
      .limit(1);

    if (existing.length > 0) {
      return reply.code(409).send({ error: "An account with this email already exists" });
    }

    const passwordHash = await hashPassword(password);
    const [created] = await db
      .insert(verifaiUsers)
      .values({
        email,
        name,
        passwordHash,
        defaultRole,
        stellarAddress: stellarAddress ?? null,
        smartAccountId: smartAccountId ?? null,
      })
      .returning({
        id: verifaiUsers.id,
        email: verifaiUsers.email,
        name: verifaiUsers.name,
        stellarAddress: verifaiUsers.stellarAddress,
        smartAccountId: verifaiUsers.smartAccountId,
        defaultRole: verifaiUsers.defaultRole,
      });

    const token = generateSessionToken();
    await db.insert(verifaiSessions).values({
      userId: created.id,
      tokenHash: sha256Hex(token),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });

    reply.setCookie(SESSION_COOKIE_NAME, token, cookieOptions());
    return reply.code(201).send({ user: created, token });
  });

  app.post("/v1/auth/login", async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid login payload" });
    }

    const { email, password } = parsed.data;
    const [user] = await db
      .select()
      .from(verifaiUsers)
      .where(eq(verifaiUsers.email, email))
      .limit(1);

    if (!user || !user.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
      return reply.code(401).send({ error: "Invalid email or password (use Passkey Sign-In if registered via Passkey)" });
    }

    const token = generateSessionToken();
    await db.insert(verifaiSessions).values({
      userId: user.id,
      tokenHash: sha256Hex(token),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });

    reply.setCookie(SESSION_COOKIE_NAME, token, cookieOptions());
    return reply.send({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        stellarAddress: user.stellarAddress,
        smartAccountId: user.smartAccountId,
        defaultRole: user.defaultRole,
      },
      token,
    });
  });

  app.post("/v1/auth/logout", async (request, reply) => {
    const cookieToken = request.cookies?.[SESSION_COOKIE_NAME];
    const authHeader = request.headers.authorization;
    const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : undefined;
    const rawToken = cookieToken || bearerToken;

    if (rawToken) {
      await db.delete(verifaiSessions).where(eq(verifaiSessions.tokenHash, sha256Hex(rawToken)));
    }

    const isProd = config.NODE_ENV === "production";
    reply.clearCookie(SESSION_COOKIE_NAME, {
      path: "/",
      secure: isProd,
      sameSite: (isProd ? "none" : "lax") as "none" | "lax",
      ...(config.COOKIE_DOMAIN ? { domain: config.COOKIE_DOMAIN } : {}),
    });
    return reply.send({ ok: true });
  });

  app.get("/v1/auth/me", async (request, reply) => {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return reply.code(401).send({ error: "Unauthorized" });
    }
    return reply.send({ user });
  });

  app.patch("/v1/auth/wallet", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const parsed = walletSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid Stellar or Smart Account address" });
    }

    const [updated] = await db
      .update(verifaiUsers)
      .set({
        ...(parsed.data.stellarAddress ? { stellarAddress: parsed.data.stellarAddress } : {}),
        ...(parsed.data.smartAccountId ? { smartAccountId: parsed.data.smartAccountId } : {}),
      })
      .where(eq(verifaiUsers.id, user.id))
      .returning({
        id: verifaiUsers.id,
        email: verifaiUsers.email,
        name: verifaiUsers.name,
        stellarAddress: verifaiUsers.stellarAddress,
        smartAccountId: verifaiUsers.smartAccountId,
        defaultRole: verifaiUsers.defaultRole,
      });

    return reply.send({ user: updated });
  });
}
