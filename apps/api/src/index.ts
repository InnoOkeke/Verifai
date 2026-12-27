import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { sql } from "drizzle-orm";
import { config } from "./config.js";
import { db, pool } from "./db/index.js";
import { authRoutes } from "./routes/auth.js";
import { taskRoutes } from "./routes/tasks.js";
import { copilotRoutes } from "./routes/copilot.js";
import { escrowRoutes } from "./routes/escrow.js";
import { integrationsRoutes } from "./routes/integrations.js";
import { relayerRoutes } from "./routes/relayer.js";
import { indexerRoutes } from "./routes/indexer.js";

const app = Fastify({
  logger: {
    level: config.NODE_ENV === "production" ? "info" : "debug",
  },
  trustProxy: config.TRUST_PROXY,
  bodyLimit: 15 * 1024 * 1024,
});

await app.register(cookie);

app.addContentTypeParser(
  "application/json",
  { parseAs: "string" },
  (_request, body, done) => {
    const raw = typeof body === "string" ? body : body.toString("utf8");
    if (raw.trim().length === 0) {
      done(null, {});
      return;
    }
    try {
      done(null, JSON.parse(raw));
    } catch (err) {
      done(err instanceof Error ? err : new Error("Invalid JSON body"), undefined);
    }
  }
);

await app.register(cors, {
  origin: config.CORS_ORIGIN.split(",").map((s) => s.trim()),
  credentials: true,
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-PAYMENT"],
});

await app.register(rateLimit, {
  max: 200,
  timeWindow: "1 minute",
});

app.get("/", async (_request, reply) => {
  return reply.send({
    service: "verifai-api",
    status: "ok",
    network: config.STELLAR_NETWORK,
    health: "/health",
  });
});

app.get("/health", async (_request, reply) => {
  try {
    await db.execute(sql`SELECT 1`);
    return reply.send({ status: "ok", db: "connected" });
  } catch {
    return reply.code(503).send({ status: "error", db: "disconnected" });
  }
});

await app.register(authRoutes);
await app.register(taskRoutes);
await app.register(copilotRoutes);
await app.register(escrowRoutes);
await app.register(integrationsRoutes);
await app.register(relayerRoutes);
await app.register(indexerRoutes);

const shutdown = async () => {
  app.log.info("Shutting down Verifai API...");
  await app.close();
  await pool.end();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: config.PORT, host: config.HOST });
