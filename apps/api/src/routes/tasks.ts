import type { FastifyInstance } from "fastify";
import { asc, desc, eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { copilotMessages, reconciliationTasks, verifaiUsers } from "../db/schema.js";
import { requireAuth } from "../lib/auth.js";
import { parseFinancialRecords, reconcileRecords } from "../lib/reconcile.js";
import { TASK_VERTICAL_IDS } from "../lib/verticals.js";
import { SUPPORTED_SETTLEMENT_ASSETS } from "../lib/assets.js";
import { getReflectorOracleRates } from "../lib/oracle.js";

const createTaskSchema = z.object({
  title: z.string().min(3).max(180).trim(),
  vertical: z.enum(TASK_VERTICAL_IDS).default("insurance_claims"),
  description: z.string().min(5).max(4000).trim(),
  bountyUsdc: z.coerce.number().positive().max(1_000_000),
  bountyAsset: z.enum(SUPPORTED_SETTLEMENT_ASSETS).default("USDC"),
  invoiceFilename: z.string().min(1).max(255).trim(),
  ledgerFilename: z.string().min(1).max(255).trim(),
  invoiceRaw: z.string().min(5).max(2_000_000),
  ledgerRaw: z.string().min(5).max(2_000_000),
  checklistLabels: z.array(z.string().min(2).max(240).trim()).min(1).max(15),
});

const updateChecklistSchema = z.object({
  checklist: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        completed: z.boolean(),
        note: z.string().max(1000).optional(),
      })
    )
    .optional(),
  discrepancyId: z.string().optional(),
  resolved: z.boolean().optional(),
  workerNote: z.string().max(1000).optional(),
});

export async function taskRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/tasks", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const whereClause =
      user.defaultRole === "business"
        ? eq(reconciliationTasks.creatorId, user.id)
        : or(
            eq(reconciliationTasks.status, "open"),
            eq(reconciliationTasks.workerId, user.id)
          );

    const rows = await db
      .select({
        id: reconciliationTasks.id,
        creatorId: reconciliationTasks.creatorId,
        workerId: reconciliationTasks.workerId,
        title: reconciliationTasks.title,
        vertical: reconciliationTasks.vertical,
        description: reconciliationTasks.description,
        bountyUsdc: reconciliationTasks.bountyUsdc,
        bountyAsset: reconciliationTasks.bountyAsset,
        status: reconciliationTasks.status,
        reconciliationSummary: reconciliationTasks.reconciliationSummary,
        escrowContractId: reconciliationTasks.escrowContractId,
        escrowStatus: reconciliationTasks.escrowStatus,
        createdAt: reconciliationTasks.createdAt,
      })
      .from(reconciliationTasks)
      .where(whereClause)
      .orderBy(desc(reconciliationTasks.createdAt));

    return reply.send({ tasks: rows });
  });

  app.post("/v1/tasks", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    if (user.defaultRole !== "business") {
      return reply
        .code(403)
        .send({ error: "Only Business accounts can create work orders" });
    }

    const parsed = createTaskSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid task payload", details: parsed.error.flatten() });
    }

    let invoiceData;
    let ledgerData;
    try {
      invoiceData = parseFinancialRecords(parsed.data.invoiceRaw);
      ledgerData = parseFinancialRecords(parsed.data.ledgerRaw);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : "Failed to parse financial files",
      });
    }

    const oracleSnapshot = await getReflectorOracleRates();
    const reconciliationSummary = reconcileRecords(
      invoiceData,
      ledgerData,
      parsed.data.bountyAsset,
      oracleSnapshot
    );
    const checklist = parsed.data.checklistLabels.map((label, idx) => ({
      id: `chk-${idx + 1}`,
      label,
      completed: false,
    }));

    const [created] = await db
      .insert(reconciliationTasks)
      .values({
        creatorId: user.id,
        title: parsed.data.title,
        vertical: parsed.data.vertical,
        description: parsed.data.description,
        bountyUsdc: parsed.data.bountyUsdc.toFixed(2),
        bountyAsset: parsed.data.bountyAsset,
        status: "open",
        invoiceFilename: parsed.data.invoiceFilename,
        ledgerFilename: parsed.data.ledgerFilename,
        invoiceData,
        ledgerData,
        reconciliationSummary,
        oracleSnapshot,
        checklist,
      })
      .returning();

    return reply.code(201).send({ task: created });
  });

  app.get("/v1/tasks/:id", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task) {
      return reply.code(404).send({ error: "Task not found" });
    }

    const isOwnerBusiness = user.defaultRole === "business" && task.creatorId === user.id;
    const isAssignedWorker = user.defaultRole === "worker" && task.workerId === user.id;
    const isPreviewingOpenTask = user.defaultRole === "worker" && !task.workerId && task.status === "open";

    if (!isOwnerBusiness && !isAssignedWorker && !isPreviewingOpenTask) {
      return reply.code(403).send({
        error:
          user.defaultRole === "business"
            ? "Access denied. This work order belongs to another business."
            : "Access denied. This task is assigned to another worker.",
      });
    }

    const [creator] = await db
      .select({
        id: verifaiUsers.id,
        name: verifaiUsers.name,
        stellarAddress: verifaiUsers.stellarAddress,
        smartAccountId: verifaiUsers.smartAccountId,
      })
      .from(verifaiUsers)
      .where(eq(verifaiUsers.id, task.creatorId))
      .limit(1);

    let worker: {
      id: string;
      name: string;
      stellarAddress: string | null;
      smartAccountId: string | null;
    } | null = null;
    if (task.workerId) {
      const [w] = await db
        .select({
          id: verifaiUsers.id,
          name: verifaiUsers.name,
          stellarAddress: verifaiUsers.stellarAddress,
          smartAccountId: verifaiUsers.smartAccountId,
        })
        .from(verifaiUsers)
        .where(eq(verifaiUsers.id, task.workerId))
        .limit(1);
      worker = w ?? null;
    }

    if (isPreviewingOpenTask) {
      const redactedTask = {
        ...task,
        invoiceData: [],
        ledgerData: [],
        reconciliationSummary: {
          ...task.reconciliationSummary,
          discrepancies: task.reconciliationSummary.discrepancies.map((d) => ({
            id: d.id,
            type: d.type,
            severity: d.severity,
            explanation: "Sensitive client record redacted until you claim this work order.",
            resolved: d.resolved,
          })),
        },
      };
      return reply.send({ task: redactedTask, creator, worker, messages: [], redacted: true });
    }

    const messages = await db
      .select()
      .from(copilotMessages)
      .where(eq(copilotMessages.taskId, id))
      .orderBy(asc(copilotMessages.createdAt));

    return reply.send({ task, creator, worker, messages, redacted: false });
  });

  app.post("/v1/tasks/:id/claim", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    if (user.defaultRole !== "worker") {
      return reply.code(403).send({ error: "Only Worker accounts can claim tasks" });
    }

    if (!user.stellarAddress && !user.smartAccountId) {
      return reply
        .code(400)
        .send({ error: "Create a Passkey Smart Account or connect a Stellar wallet before claiming a task" });
    }

    const { id } = request.params as { id: string };
    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task) {
      return reply.code(404).send({ error: "Task not found" });
    }
    if (task.creatorId === user.id) {
      return reply.code(400).send({ error: "Task creator cannot claim their own task" });
    }
    if (task.workerId && task.workerId !== user.id) {
      return reply.code(409).send({ error: "Task has already been claimed by another worker" });
    }

    const [updated] = await db
      .update(reconciliationTasks)
      .set({
        workerId: user.id,
        status: task.status === "open" ? "claimed" : task.status,
        updatedAt: new Date(),
      })
      .where(eq(reconciliationTasks.id, id))
      .returning();

    return reply.send({ task: updated });
  });

  app.patch("/v1/tasks/:id/checklist", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const parsed = updateChecklistSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid checklist update" });
    }

    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task) {
      return reply.code(404).send({ error: "Task not found" });
    }
    if (user.defaultRole !== "worker" || task.workerId !== user.id) {
      return reply.code(403).send({
        error: "Only the assigned Worker can update execution checklist and discrepancy resolutions",
      });
    }

    const nextChecklist = parsed.data.checklist ?? task.checklist;
    const nextSummary = { ...task.reconciliationSummary };

    if (parsed.data.discrepancyId) {
      nextSummary.discrepancies = nextSummary.discrepancies.map((d) =>
        d.id === parsed.data.discrepancyId
          ? {
              ...d,
              resolved: parsed.data.resolved ?? d.resolved,
              workerNote: parsed.data.workerNote ?? d.workerNote,
            }
          : d
      );
    }

    const [updated] = await db
      .update(reconciliationTasks)
      .set({
        checklist: nextChecklist,
        reconciliationSummary: nextSummary,
        updatedAt: new Date(),
      })
      .where(eq(reconciliationTasks.id, id))
      .returning();

    return reply.send({ task: updated });
  });
}
