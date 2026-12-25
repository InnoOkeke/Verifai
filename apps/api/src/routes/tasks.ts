import type { FastifyInstance } from "fastify";
import { asc, desc, eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { copilotMessages, reconciliationTasks, taskDocuments, verifaiUsers } from "../db/schema.js";
import { requireAuth } from "../lib/auth.js";
import { parseFinancialRecords, reconcileRecords } from "../lib/reconcile.js";
import { TASK_VERTICAL_IDS } from "../lib/verticals.js";
import { SUPPORTED_SETTLEMENT_ASSETS } from "../lib/assets.js";
import { getReflectorOracleRates } from "../lib/oracle.js";
import {
  extractTextFromUploadedFile,
  retrieveDecryptedDocument,
  storeEncryptedDocument,
} from "../lib/vault.js";

const uploadedFileSchema = z.object({
  filename: z.string().min(1).max(255).trim(),
  mimeType: z.string().min(1).max(128).trim(),
  base64: z.string().min(4).max(12_000_000),
});

const createTaskSchema = z.object({
  title: z.string().min(3).max(180).trim(),
  vertical: z.enum(TASK_VERTICAL_IDS).default("insurance_claims"),
  description: z.string().min(5).max(4000).trim(),
  bountyUsdc: z.coerce.number().positive().max(1_000_000),
  bountyAsset: z.enum(SUPPORTED_SETTLEMENT_ASSETS).default("USDC"),
  invoiceFilename: z.string().min(1).max(255).trim().optional(),
  ledgerFilename: z.string().min(1).max(255).trim().optional(),
  invoiceRaw: z.string().max(2_000_000).optional(),
  ledgerRaw: z.string().max(2_000_000).optional(),
  invoiceFile: uploadedFileSchema.optional(),
  ledgerFile: uploadedFileSchema.optional(),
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

    const primaryBuffer = parsed.data.invoiceFile
      ? Buffer.from(parsed.data.invoiceFile.base64, "base64")
      : Buffer.from(parsed.data.invoiceRaw ?? "", "utf8");
    const referenceBuffer = parsed.data.ledgerFile
      ? Buffer.from(parsed.data.ledgerFile.base64, "base64")
      : Buffer.from(parsed.data.ledgerRaw ?? "", "utf8");

    if (primaryBuffer.byteLength < 3 || referenceBuffer.byteLength < 3) {
      return reply
        .code(400)
        .send({ error: "Both primary and reference documents are required" });
    }

    const invoiceFilename =
      parsed.data.invoiceFile?.filename || parsed.data.invoiceFilename || "primary_records.csv";
    const ledgerFilename =
      parsed.data.ledgerFile?.filename || parsed.data.ledgerFilename || "reference_ledger.csv";
    const invoiceMime = parsed.data.invoiceFile?.mimeType || "text/plain";
    const ledgerMime = parsed.data.ledgerFile?.mimeType || "text/plain";

    let invoiceText: string;
    let ledgerText: string;
    let invoiceData;
    let ledgerData;
    try {
      invoiceText = parsed.data.invoiceFile
        ? await extractTextFromUploadedFile(invoiceFilename, invoiceMime, primaryBuffer)
        : (parsed.data.invoiceRaw ?? "");
      ledgerText = parsed.data.ledgerFile
        ? await extractTextFromUploadedFile(ledgerFilename, ledgerMime, referenceBuffer)
        : (parsed.data.ledgerRaw ?? "");

      invoiceData = parseFinancialRecords(invoiceText);
      ledgerData = parseFinancialRecords(ledgerText);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : "Failed to parse uploaded documents",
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
        invoiceFilename,
        ledgerFilename,
        invoiceData,
        ledgerData,
        reconciliationSummary,
        oracleSnapshot,
        checklist,
      })
      .returning();

    const documents = await Promise.all([
      storeEncryptedDocument({
        taskId: created.id,
        role: "primary",
        filename: invoiceFilename,
        mimeType: invoiceMime,
        data: primaryBuffer,
      }),
      storeEncryptedDocument({
        taskId: created.id,
        role: "reference",
        filename: ledgerFilename,
        mimeType: ledgerMime,
        data: referenceBuffer,
      }),
    ]);

    return reply.code(201).send({ task: created, documents });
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

    const rawDocs = await db
      .select({
        id: taskDocuments.id,
        role: taskDocuments.role,
        filename: taskDocuments.filename,
        mimeType: taskDocuments.mimeType,
        sizeBytes: taskDocuments.sizeBytes,
        sha256Hash: taskDocuments.sha256Hash,
        purgedAt: taskDocuments.purgedAt,
        createdAt: taskDocuments.createdAt,
      })
      .from(taskDocuments)
      .where(eq(taskDocuments.taskId, id))
      .orderBy(asc(taskDocuments.createdAt));

    const documents = rawDocs.map((d) => ({
      ...d,
      purgedAt: d.purgedAt ? d.purgedAt.toISOString() : null,
      createdAt: d.createdAt.toISOString(),
    }));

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
      return reply.send({
        task: redactedTask,
        creator,
        worker,
        messages: [],
        documents,
        redacted: true,
      });
    }

    const messages = await db
      .select()
      .from(copilotMessages)
      .where(eq(copilotMessages.taskId, id))
      .orderBy(asc(copilotMessages.createdAt));

    return reply.send({ task, creator, worker, messages, documents, redacted: false });
  });

  app.get("/v1/tasks/:id/documents/:docId", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const { id, docId } = request.params as { id: string; docId: string };
    const [task] = await db
      .select({ creatorId: reconciliationTasks.creatorId, workerId: reconciliationTasks.workerId })
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task) {
      return reply.code(404).send({ error: "Task not found" });
    }
    const isOwnerBusiness = user.defaultRole === "business" && task.creatorId === user.id;
    const isAssignedWorker = user.defaultRole === "worker" && task.workerId === user.id;
    if (!isOwnerBusiness && !isAssignedWorker) {
      return reply
        .code(403)
        .send({ error: "Only the owning Business or assigned Worker can access encrypted source files" });
    }

    const result = await retrieveDecryptedDocument(id, docId);
    if (result.status === "not_found") {
      return reply.code(404).send({ error: "Document not found in encrypted vault" });
    }
    if (result.status === "purged") {
      return reply.code(410).send({
        error: "Source document was permanently purged after escrow settlement",
        purgedAt: result.purgedAt,
        sha256Hash: result.sha256Hash,
      });
    }

    const safeFilename = result.filename.replace(/["\\\r\n]/g, "_");
    return reply
      .header("Content-Type", result.mimeType || "application/octet-stream")
      .header("Content-Disposition", `attachment; filename="${safeFilename}"`)
      .header("Cache-Control", "no-store")
      .send(result.buffer);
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
