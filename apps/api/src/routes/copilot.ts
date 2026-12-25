import type { FastifyInstance } from "fastify";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { copilotMessages, reconciliationTasks } from "../db/schema.js";
import { requireAuth } from "../lib/auth.js";
import { askReconciliationCopilot, generateReconciliationReport } from "../lib/llm.js";
import { verifyX402Payment } from "../lib/stellar.js";

const copilotSchema = z.object({
  question: z.string().min(1).max(2000).trim(),
});

export async function copilotRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/tasks/:id/copilot", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const parsed = copilotSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Question is required" });
    }

    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task) {
      return reply.code(404).send({ error: "Task not found" });
    }
    if (task.workerId !== user.id && task.creatorId !== user.id) {
      return reply.code(403).send({ error: "Only the assigned worker or creator can use the copilot" });
    }

    const history = await db
      .select({ sender: copilotMessages.sender, content: copilotMessages.content })
      .from(copilotMessages)
      .where(eq(copilotMessages.taskId, id))
      .orderBy(asc(copilotMessages.createdAt));

    await db.insert(copilotMessages).values({
      taskId: id,
      sender: "worker",
      content: parsed.data.question,
    });

    const answer = await askReconciliationCopilot({
      title: task.title,
      vertical: task.vertical,
      customVerticalLabel: task.customVerticalLabel,
      deliverableFormat: task.deliverableFormat,
      description: task.description,
      summary: task.reconciliationSummary,
      checklist: task.checklist,
      invoices: task.invoiceData,
      ledger: task.ledgerData,
      history,
      question: parsed.data.question,
    });

    const [savedReply] = await db
      .insert(copilotMessages)
      .values({
        taskId: id,
        sender: "copilot",
        content: answer,
      })
      .returning();

    return reply.send({ message: savedReply });
  });

  app.post("/v1/tasks/:id/verify-x402", async (request, reply) => {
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
    if (user.defaultRole !== "worker" || task.workerId !== user.id) {
      return reply.code(403).send({
        error: "Only the assigned Worker can run the x402 AI verification audit",
      });
    }

    const expectedMemo = `x402-${task.id.slice(0, 8)}`;
    const xPaymentHeader = request.headers["x-payment"];
    const txHash = Array.isArray(xPaymentHeader) ? xPaymentHeader[0] : xPaymentHeader;

    if (!task.x402TxHash && !txHash) {
      return reply.code(402).send({
        error: "Payment Required",
        x402: {
          scheme: "stellar-usdc",
          network: config.STELLAR_NETWORK,
          receiver: config.X402_RECEIVER_ADDRESS,
          amountUsdc: config.X402_PRICE_USDC.toFixed(2),
          assetCode: "USDC",
          assetIssuer: config.STELLAR_USDC_ISSUER,
          assetSac: config.STELLAR_USDC_SAC,
          memo: expectedMemo,
        },
      });
    }

    const verifiedHash = task.x402TxHash || txHash!;
    if (!task.x402TxHash) {
      try {
        await verifyX402Payment({
          txHash: verifiedHash,
          expectedMemo,
        });
      } catch (err) {
        return reply.code(402).send({
          error: err instanceof Error ? err.message : "x402 payment verification failed",
        });
      }
    }

    const { reportMarkdown, reportHash } = await generateReconciliationReport({
      taskId: task.id,
      vertical: task.vertical,
      customVerticalLabel: task.customVerticalLabel,
      deliverableFormat: task.deliverableFormat,
      description: task.description,
      title: task.title,
      summary: task.reconciliationSummary,
      checklist: task.checklist,
    });

    const [updated] = await db
      .update(reconciliationTasks)
      .set({
        x402TxHash: verifiedHash,
        x402VerifiedAt: task.x402VerifiedAt ?? new Date(),
        reportMarkdown,
        reportHash,
        updatedAt: new Date(),
      })
      .where(eq(reconciliationTasks.id, id))
      .returning();

    return reply.send({ task: updated });
  });
}
