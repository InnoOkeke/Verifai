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
  role: z.enum(["primary", "reference", "attachment"]).optional(),
});

const createTaskSchema = z.object({
  mode: z.enum(["general", "reconcile"]).optional().default("general"),
  title: z.string().min(3).max(180).trim(),
  vertical: z.enum(TASK_VERTICAL_IDS).default("insurance_claims"),
  customVerticalLabel: z.string().max(120).trim().optional(),
  deliverableFormat: z.string().min(2).max(120).trim().optional().default("Verified Audit Report"),
  deadlineAt: z.string().datetime().optional().nullable(),
  description: z.string().min(10).max(8000).trim(),
  bountyUsdc: z.coerce.number().positive().max(1_000_000),
  bountyAsset: z.enum(SUPPORTED_SETTLEMENT_ASSETS).default("USDC"),
  invoiceFilename: z.string().min(1).max(255).trim().optional(),
  ledgerFilename: z.string().min(1).max(255).trim().optional(),
  invoiceRaw: z.string().max(2_000_000).optional(),
  ledgerRaw: z.string().max(2_000_000).optional(),
  invoiceFile: uploadedFileSchema.optional(),
  ledgerFile: uploadedFileSchema.optional(),
  attachments: z.array(uploadedFileSchema).max(10).optional().default([]),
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
        customVerticalLabel: reconciliationTasks.customVerticalLabel,
        deliverableFormat: reconciliationTasks.deliverableFormat,
        deadlineAt: reconciliationTasks.deadlineAt,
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

    if (parsed.data.vertical === "custom" && !parsed.data.customVerticalLabel?.trim()) {
      return reply
        .code(400)
        .send({ error: "Provide a custom workflow name when Custom Workflow is selected" });
    }

    const isReconcileMode =
      parsed.data.mode === "reconcile" ||
      Boolean(
        (parsed.data.invoiceFile || parsed.data.invoiceRaw?.trim()) &&
          (parsed.data.ledgerFile || parsed.data.ledgerRaw?.trim())
      );

    const oracleSnapshot = await getReflectorOracleRates();
    const filesToVault: Array<{
      role: "primary" | "reference" | "attachment";
      filename: string;
      mimeType: string;
      data: Buffer;
    }> = [];

    let invoiceFilename = "work_brief.txt";
    let ledgerFilename = "acceptance_criteria.txt";
    let invoiceData: ReturnType<typeof parseFinancialRecords> = [];
    let ledgerData: ReturnType<typeof parseFinancialRecords> = [];
    let reconciliationSummary: ReturnType<typeof reconcileRecords>;

    try {
      if (isReconcileMode) {
        const primaryBuffer = parsed.data.invoiceFile
          ? Buffer.from(parsed.data.invoiceFile.base64, "base64")
          : Buffer.from(parsed.data.invoiceRaw ?? "", "utf8");
        const referenceBuffer = parsed.data.ledgerFile
          ? Buffer.from(parsed.data.ledgerFile.base64, "base64")
          : Buffer.from(parsed.data.ledgerRaw ?? "", "utf8");

        if (primaryBuffer.byteLength < 3 || referenceBuffer.byteLength < 3) {
          return reply
            .code(400)
            .send({ error: "Auto-Compare mode requires both a primary and a reference dataset" });
        }

        invoiceFilename =
          parsed.data.invoiceFile?.filename || parsed.data.invoiceFilename || "primary_records.csv";
        ledgerFilename =
          parsed.data.ledgerFile?.filename || parsed.data.ledgerFilename || "reference_ledger.csv";
        const invoiceMime = parsed.data.invoiceFile?.mimeType || "text/plain";
        const ledgerMime = parsed.data.ledgerFile?.mimeType || "text/plain";

        const invoiceText = parsed.data.invoiceFile
          ? await extractTextFromUploadedFile(invoiceFilename, invoiceMime, primaryBuffer)
          : (parsed.data.invoiceRaw ?? "");
        const ledgerText = parsed.data.ledgerFile
          ? await extractTextFromUploadedFile(ledgerFilename, ledgerMime, referenceBuffer)
          : (parsed.data.ledgerRaw ?? "");

        invoiceData = parseFinancialRecords(invoiceText);
        ledgerData = parseFinancialRecords(ledgerText);
        reconciliationSummary = reconcileRecords(
          invoiceData,
          ledgerData,
          parsed.data.bountyAsset,
          oracleSnapshot
        );

        filesToVault.push(
          { role: "primary", filename: invoiceFilename, mimeType: invoiceMime, data: primaryBuffer },
          { role: "reference", filename: ledgerFilename, mimeType: ledgerMime, data: referenceBuffer }
        );

        for (const att of parsed.data.attachments) {
          filesToVault.push({
            role: "attachment",
            filename: att.filename,
            mimeType: att.mimeType,
            data: Buffer.from(att.base64, "base64"),
          });
        }
      } else {
        // Flexible Document Packet / Custom Brief mode (0 to 10 encrypted files)
        const allFiles = [
          ...(parsed.data.invoiceFile ? [parsed.data.invoiceFile] : []),
          ...(parsed.data.ledgerFile ? [parsed.data.ledgerFile] : []),
          ...parsed.data.attachments,
        ].slice(0, 10);

        if (allFiles.length > 0) {
          invoiceFilename = allFiles[0].filename;
          ledgerFilename = allFiles[1]?.filename || `${allFiles.length} encrypted file(s)`;
        }

        const extractedItems: ReturnType<typeof parseFinancialRecords> = [];
        for (let idx = 0; idx < allFiles.length; idx += 1) {
          const f = allFiles[idx];
          const buf = Buffer.from(f.base64, "base64");
          const role = idx === 0 ? "primary" : f.role ?? "attachment";
          filesToVault.push({
            role,
            filename: f.filename,
            mimeType: f.mimeType,
            data: buf,
          });
          try {
            const text = await extractTextFromUploadedFile(f.filename, f.mimeType, buf);
            if (text.trim().length > 0) {
              const items = parseFinancialRecords(text);
              extractedItems.push(...items.slice(0, 100));
            }
          } catch {
            extractedItems.push({
              id: `DOC-${idx + 1}`,
              date: new Date().toISOString().slice(0, 10),
              counterparty: f.filename,
              description: `Encrypted attachment (${f.mimeType}, ${Math.max(1, Math.round(buf.byteLength / 1024))} KB)`,
              amount: 0,
              currency: parsed.data.bountyAsset,
            });
          }
        }

        if (parsed.data.invoiceRaw?.trim()) {
          const rawBuf = Buffer.from(parsed.data.invoiceRaw.trim(), "utf8");
          filesToVault.push({
            role: allFiles.length === 0 ? "primary" : "attachment",
            filename: parsed.data.invoiceFilename || "work_notes.txt",
            mimeType: "text/plain",
            data: rawBuf,
          });
          try {
            extractedItems.push(...parseFinancialRecords(parsed.data.invoiceRaw.trim()).slice(0, 100));
          } catch {
            // Keep brief description as context
          }
        }

        invoiceData = extractedItems;
        ledgerData = [];
        const totalAmt = Number(
          extractedItems.reduce((sum, r) => sum + (Number.isFinite(r.amount) ? r.amount : 0), 0).toFixed(2)
        );
        reconciliationSummary = {
          totalInvoices: extractedItems.length,
          totalLedgerRows: 0,
          invoiceTotalAmount: totalAmt,
          ledgerTotalAmount: 0,
          netVariance: 0,
          matchedCount: 0,
          discrepancies: [],
        };
      }
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : "Failed to parse uploaded documents",
      });
    }

    const checklist = parsed.data.checklistLabels.map((label, idx) => ({
      id: `chk-${idx + 1}`,
      label,
      completed: false,
    }));

    const deadlineDate = parsed.data.deadlineAt ? new Date(parsed.data.deadlineAt) : null;

    const [created] = await db
      .insert(reconciliationTasks)
      .values({
        creatorId: user.id,
        title: parsed.data.title,
        vertical: parsed.data.vertical,
        customVerticalLabel:
          parsed.data.vertical === "custom" ? parsed.data.customVerticalLabel?.trim() || null : null,
        deliverableFormat: parsed.data.deliverableFormat,
        deadlineAt: deadlineDate && !Number.isNaN(deadlineDate.getTime()) ? deadlineDate : null,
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

    const documents = await Promise.all(
      filesToVault.map((f) =>
        storeEncryptedDocument({
          taskId: created.id,
          role: f.role,
          filename: f.filename,
          mimeType: f.mimeType,
          data: f.data,
        })
      )
    );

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
