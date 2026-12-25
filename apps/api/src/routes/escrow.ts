import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { z } from "zod";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { reconciliationTasks, verifaiUsers } from "../db/schema.js";
import { requireAuth } from "../lib/auth.js";
import { getSettlementAsset, SETTLEMENT_ASSETS } from "../lib/assets.js";
import {
  approveMilestone,
  deploySingleReleaseEscrow,
  disputeSingleReleaseEscrow,
  fundSingleReleaseEscrow,
  getEscrowByContractId,
  markMilestoneCompleted,
  releaseSingleReleaseFunds,
  sendSignedEscrowTransaction,
} from "../lib/trustlessWork.js";
import { purgeTaskDocuments } from "../lib/vault.js";

const confirmSchema = z.object({
  contractId: z.string().min(10).max(128).optional(),
  engagementId: z.string().min(3).max(128).optional(),
  txHash: z.string().min(10).max(128).optional(),
  escrowStatus: z.string().min(1).max(64).optional(),
  nextStatus: z.enum([
    "escrow_deployed",
    "escrow_funded",
    "in_review",
    "approved",
    "completed",
    "disputed",
    "resolved",
  ]),
});

export async function escrowRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/config/escrow", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    return reply.send({
      network: config.STELLAR_NETWORK,
      platformAddress: config.VERIFAI_PLATFORM_ADDRESS,
      disputeResolverAddress: config.VERIFAI_DISPUTE_RESOLVER_ADDRESS,
      trustlessWorkFeeAddress: config.VERIFAI_PLATFORM_ADDRESS,
      platformFeePercent: config.VERIFAI_PLATFORM_FEE_PERCENT,
      usdcTrustlineAddress: config.STELLAR_USDC_ISSUER,
      usdcSacAddress: config.STELLAR_USDC_SAC,
      usdcSymbol: "USDC",
      assets: SETTLEMENT_ASSETS,
    });
  });

  app.post("/v1/tasks/:id/escrow/deploy", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const businessAccount = user.smartAccountId || user.stellarAddress;
    if (!businessAccount) {
      return reply
        .code(400)
        .send({ error: "Create your Passkey Smart Account before deploying an escrow" });
    }
    if (!config.RELAYER_SECRET_KEY) {
      return reply
        .code(503)
        .send({ error: "Verifai gasless relayer is not configured on this server" });
    }

    const { id } = request.params as { id: string };
    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task) return reply.code(404).send({ error: "Task not found" });
    if (user.defaultRole !== "business" || task.creatorId !== user.id) {
      return reply.code(403).send({ error: "Only the owning Business account can deploy the escrow" });
    }
    if (!task.workerId) {
      return reply.code(400).send({ error: "A worker must claim the task before deploying escrow" });
    }

    const [worker] = await db
      .select({
        stellarAddress: verifaiUsers.stellarAddress,
        smartAccountId: verifaiUsers.smartAccountId,
      })
      .from(verifaiUsers)
      .where(eq(verifaiUsers.id, task.workerId))
      .limit(1);

    const workerAccount = worker?.smartAccountId || worker?.stellarAddress;
    if (!workerAccount) {
      return reply
        .code(400)
        .send({ error: "Assigned worker does not have a Passkey Smart Account set" });
    }

    const relayerKeypair = Keypair.fromSecret(config.RELAYER_SECRET_KEY);
    const networkPassphrase =
      config.STELLAR_NETWORK === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
    const assetMeta = getSettlementAsset(task.bountyAsset);
    const engagementId = `verifai-${task.id.slice(0, 8)}-${Date.now().toString(36)}`;

    const deployRes = await deploySingleReleaseEscrow({
      signerAddress: relayerKeypair.publicKey(),
      engagementId,
      title: task.title,
      description: task.description,
      approverAddress: businessAccount,
      workerAddress: workerAccount,
      amountUsdc: Number(task.bountyUsdc),
      assetSymbol: assetMeta.symbol,
      assetIssuer: assetMeta.issuer,
      milestoneDescription: `Complete reconciliation audit for ${task.invoiceFilename} vs ${task.ledgerFilename}`,
    });

    if (!deployRes.unsignedTransaction) {
      return reply
        .code(502)
        .send({ error: "Trustless Work did not return an unsigned deployment transaction" });
    }

    const tx = TransactionBuilder.fromXDR(deployRes.unsignedTransaction, networkPassphrase);
    tx.sign(relayerKeypair);

    const submitted = await sendSignedEscrowTransaction(tx.toXDR());
    if (submitted.status !== "SUCCESS" || !submitted.contractId) {
      return reply.code(502).send({
        error: submitted.message || "Failed to deploy Trustless Work escrow on Soroban",
      });
    }

    const [updated] = await db
      .update(reconciliationTasks)
      .set({
        escrowEngagementId: engagementId,
        escrowContractId: submitted.contractId,
        escrowStatus: "deployed",
        status: "escrow_deployed",
        updatedAt: new Date(),
      })
      .where(eq(reconciliationTasks.id, id))
      .returning();

    return reply.send({
      status: "SUCCESS",
      contractId: submitted.contractId,
      escrow: submitted.escrow,
      task: updated,
    });
  });

  app.post("/v1/tasks/:id/escrow/fund", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user || !user.stellarAddress) {
      return reply.code(400).send({ error: "Connect your Stellar wallet first" });
    }

    const { id } = request.params as { id: string };
    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task || !task.escrowContractId) {
      return reply.code(400).send({ error: "Escrow contract must be deployed first" });
    }
    if (user.defaultRole !== "business" || task.creatorId !== user.id) {
      return reply.code(403).send({ error: "Only the owning Business account can fund the escrow" });
    }

    const twRes = await fundSingleReleaseEscrow({
      contractId: task.escrowContractId,
      signerAddress: user.stellarAddress,
      amountUsdc: Number(task.bountyUsdc),
    });

    return reply.send(twRes);
  });

  app.post("/v1/tasks/:id/escrow/complete", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user || !user.stellarAddress) {
      return reply.code(400).send({ error: "Connect your Stellar wallet first" });
    }

    const { id } = request.params as { id: string };
    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task || !task.escrowContractId) {
      return reply.code(400).send({ error: "Escrow contract not found" });
    }
    if (user.defaultRole !== "worker" || task.workerId !== user.id) {
      return reply.code(403).send({ error: "Only the assigned Worker can submit completion" });
    }
    if (!task.reportHash) {
      return reply
        .code(400)
        .send({ error: "Run the x402 AI verification audit to generate a reportHash first" });
    }

    const twRes = await markMilestoneCompleted({
      contractId: task.escrowContractId,
      workerAddress: user.stellarAddress,
      evidence: `sha256:${task.reportHash}`,
    });

    return reply.send(twRes);
  });

  app.post("/v1/tasks/:id/escrow/approve", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user || !user.stellarAddress) {
      return reply.code(400).send({ error: "Connect your Stellar wallet first" });
    }

    const { id } = request.params as { id: string };
    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task || !task.escrowContractId) {
      return reply.code(400).send({ error: "Escrow contract not found" });
    }
    if (user.defaultRole !== "business" || task.creatorId !== user.id) {
      return reply.code(403).send({ error: "Only the owning Business account can approve" });
    }

    const twRes = await approveMilestone({
      contractId: task.escrowContractId,
      approverAddress: user.stellarAddress,
    });

    return reply.send(twRes);
  });

  app.post("/v1/tasks/:id/escrow/release", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user || !user.stellarAddress) {
      return reply.code(400).send({ error: "Connect your Stellar wallet first" });
    }

    const { id } = request.params as { id: string };
    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task || !task.escrowContractId) {
      return reply.code(400).send({ error: "Escrow contract not found" });
    }
    if (user.defaultRole !== "business" || task.creatorId !== user.id) {
      return reply.code(403).send({ error: "Only the owning Business account can release funds" });
    }

    const twRes = await releaseSingleReleaseFunds({
      contractId: task.escrowContractId,
      releaseSignerAddress: user.stellarAddress,
    });

    return reply.send(twRes);
  });

  app.post("/v1/tasks/:id/escrow/dispute", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user || !user.stellarAddress) {
      return reply.code(400).send({ error: "Connect your Stellar wallet first" });
    }

    const { id } = request.params as { id: string };
    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task || !task.escrowContractId) {
      return reply.code(400).send({ error: "Escrow contract not found" });
    }
    if (task.creatorId !== user.id && task.workerId !== user.id) {
      return reply.code(403).send({ error: "Forbidden" });
    }

    const twRes = await disputeSingleReleaseEscrow({
      contractId: task.escrowContractId,
      signerAddress: user.stellarAddress,
    });

    return reply.send(twRes);
  });

  app.post("/v1/tasks/:id/escrow/confirm", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const parsed = confirmSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid confirmation payload" });
    }

    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task) return reply.code(404).send({ error: "Task not found" });

    const isOwnerBusiness = user.defaultRole === "business" && task.creatorId === user.id;
    const isAssignedWorker = user.defaultRole === "worker" && task.workerId === user.id;
    const isDisputeResolver = Boolean(
      user.stellarAddress && user.stellarAddress === config.VERIFAI_DISPUTE_RESOLVER_ADDRESS
    );

    const businessOnlyTransitions = new Set([
      "escrow_deployed",
      "escrow_funded",
      "approved",
      "completed",
    ]);
    if (businessOnlyTransitions.has(parsed.data.nextStatus) && !isOwnerBusiness) {
      return reply
        .code(403)
        .send({ error: "Only the owning Business account can confirm this escrow transition" });
    }
    if (parsed.data.nextStatus === "in_review" && !isAssignedWorker) {
      return reply
        .code(403)
        .send({ error: "Only the assigned Worker can confirm milestone submission" });
    }
    if (
      parsed.data.nextStatus === "disputed" &&
      !isOwnerBusiness &&
      !isAssignedWorker
    ) {
      return reply.code(403).send({ error: "Forbidden" });
    }
    if (parsed.data.nextStatus === "resolved" && !isDisputeResolver) {
      return reply
        .code(403)
        .send({ error: "Only the designated Dispute Resolver can confirm dispute resolution" });
    }

    const contractId = parsed.data.contractId || task.escrowContractId;
    let escrowState: string | null = parsed.data.escrowStatus ?? parsed.data.nextStatus;
    if (contractId && !parsed.data.escrowStatus) {
      try {
        const live = await getEscrowByContractId(contractId);
        if (typeof live.status === "string") {
          escrowState = live.status;
        }
      } catch {
        // Keep nextStatus if indexer has not indexed the latest ledger yet
      }
    }

    const [updated] = await db
      .update(reconciliationTasks)
      .set({
        ...(contractId ? { escrowContractId: contractId } : {}),
        ...(parsed.data.engagementId ? { escrowEngagementId: parsed.data.engagementId } : {}),
        ...(parsed.data.txHash ? { lastTxHash: parsed.data.txHash } : {}),
        escrowStatus: escrowState,
        status: parsed.data.nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(reconciliationTasks.id, id))
      .returning();

    let purgeResult: { purgedCount: number; purgedAt: string } | null = null;
    if (parsed.data.nextStatus === "completed" || parsed.data.nextStatus === "resolved") {
      try {
        purgeResult = await purgeTaskDocuments(id);
      } catch (err) {
        app.log.error({ err, taskId: id }, "Failed to auto-purge vault documents after settlement");
      }
    }

    const [finalTask] = purgeResult
      ? await db
          .select()
          .from(reconciliationTasks)
          .where(eq(reconciliationTasks.id, id))
          .limit(1)
      : [updated];

    return reply.send({ task: finalTask ?? updated, purged: purgeResult });
  });
}
