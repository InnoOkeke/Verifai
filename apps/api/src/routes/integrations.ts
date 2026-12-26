import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  Account,
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { reconciliationTasks } from "../db/schema.js";
import { requireAuth } from "../lib/auth.js";
import { SETTLEMENT_ASSETS, SUPPORTED_SETTLEMENT_ASSETS } from "../lib/assets.js";
import { getReflectorOracleRates } from "../lib/oracle.js";
import { generateZkComplianceProof, verifyZkComplianceProof } from "../lib/zkCompliance.js";

// Official Circle CCTP Testnet contracts on Stellar Domain 27
const CCTP_CONFIG = {
  stellarDomain: 27,
  irisApiUrl:
    process.env.CIRCLE_IRIS_API_URL ||
    (config.STELLAR_NETWORK === "mainnet"
      ? "https://iris-api.circle.com"
      : "https://iris-api-sandbox.circle.com"),
  tokenMessengerMinter:
    process.env.CCTP_TOKEN_MESSENGER_MINTER ||
    "CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP",
  messageTransmitter:
    process.env.CCTP_MESSAGE_TRANSMITTER ||
    "CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY",
  cctpForwarder:
    process.env.CCTP_FORWARDER ||
    "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ",
  supportedSourceDomains: [
    {
      domain: 6,
      name: "Base Sepolia",
      chainId: 84532,
      hexChainId: "0x14a34",
      usdcContract: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      tokenMessengerV2: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
      explorerBase: "https://sepolia.basescan.org",
    },
    {
      domain: 0,
      name: "Ethereum Sepolia",
      chainId: 11155111,
      hexChainId: "0xaa36a7",
      usdcContract: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
      tokenMessengerV2: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
      explorerBase: "https://sepolia.etherscan.io",
    },
    {
      domain: 3,
      name: "Arbitrum Sepolia",
      chainId: 421614,
      hexChainId: "0x66eee",
      usdcContract: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
      tokenMessengerV2: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
      explorerBase: "https://sepolia.arbiscan.io",
    },
    {
      domain: 2,
      name: "OP Sepolia",
      chainId: 11155420,
      hexChainId: "0xaa37dc",
      usdcContract: "0x5fd84259d66Cd46123540766Be93DFE6D43130D7",
      tokenMessengerV2: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
      explorerBase: "https://sepolia-optimism.etherscan.io",
    },
  ],
};

// Official Blend v2.1 Testnet contracts (from blend-capital/blend-utils/testnet.contracts.json)
const BLEND_CONFIG = {
  poolId:
    process.env.BLEND_V2_POOL_ID ||
    "CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF",
  xlmReserveContract:
    process.env.BLEND_V2_XLM_CONTRACT ||
    "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  usdcReserveContract:
    process.env.BLEND_V2_USDC_CONTRACT ||
    "CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU",
  backstopId:
    process.env.BLEND_V2_BACKSTOP_ID ||
    "CBDVWXT433PRVTUNM56C3JREF3HIZHRBA64NB2C3B2UNCKIS65ZYCLZA",
};

const SIM_SOURCE = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";

const cctpReceiveSchema = z.object({
  signerAddress: z.string().regex(/^G[A-Z2-7]{55}$/),
  messageHex: z.string().min(10),
  attestationHex: z.string().min(10),
});

const cctpRelayReceiveSchema = z.object({
  messageHex: z.string().min(10),
  attestationHex: z.string().min(10),
});

const blendSupplySchema = z.object({
  signerAddress: z.string().regex(/^G[A-Z2-7]{55}$/),
  amountUsdc: z.coerce.number().positive().max(1_000_000),
});

function getSorobanRpcUrl(): string {
  return (
    process.env.STELLAR_RPC_URL ||
    (config.STELLAR_NETWORK === "mainnet"
      ? "https://mainnet.sorobanrpc.com"
      : "https://soroban-testnet.stellar.org")
  );
}

function getSorobanRpc(): { server: rpc.Server; networkPassphrase: string; rpcUrl: string } {
  const rpcUrl = getSorobanRpcUrl();
  const networkPassphrase =
    config.STELLAR_NETWORK === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
  return { server: new rpc.Server(rpcUrl), networkPassphrase, rpcUrl };
}

async function pollSorobanTxRaw(rpcUrl: string, txHash: string): Promise<void> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const res = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getTransaction",
        params: { hash: txHash },
      }),
    });
    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as {
        result?: { status?: string };
      };
      if (json.result?.status === "SUCCESS") return;
      if (json.result?.status === "FAILED") {
        throw new Error(`Soroban transaction failed on-chain (${txHash.slice(0, 10)}...)`);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error(`Timed out waiting for Soroban confirmation (${txHash.slice(0, 10)}...)`);
}

interface BlendMetrics {
  totalSuppliedUsdc: number;
  totalBorrowedUsdc: number;
  utilizationPercent: number;
  estimatedSupplyApyPercent: number;
  bRate: number;
}

function computeBlendMetrics(reserveData: Record<string, unknown> | null): BlendMetrics {
  const data = (reserveData?.data ?? {}) as Record<string, unknown>;
  const cfg = (reserveData?.config ?? {}) as Record<string, unknown>;
  const bSupply = Number(data.b_supply ?? 0);
  const bRate = Number(data.b_rate ?? 1e12) / 1e12;
  const dSupply = Number(data.d_supply ?? 0);
  const dRate = Number(data.d_rate ?? 1e12) / 1e12;

  const totalSuppliedUsdc = (bSupply * bRate) / 1e7;
  const totalBorrowedUsdc = (dSupply * dRate) / 1e7;
  const utilization = totalSuppliedUsdc > 0 ? Math.min(1, totalBorrowedUsdc / totalSuppliedUsdc) : 0;

  // Blend v2 kinked interest rate model (7-decimal fixed point config parameters)
  const targetUtil = Number(cfg.util ?? 7_000_000) / 1e7;
  const rBase = Number(cfg.r_base ?? 5_000) / 1e7;
  const rOne = Number(cfg.r_one ?? 300_000) / 1e7;
  const rTwo = Number(cfg.r_two ?? 1_000_000) / 1e7;
  const rThree = Number(cfg.r_three ?? 10_000_000) / 1e7;
  const irMod = Math.max(0.1, Number(data.ir_mod ?? 10_000_000) / 1e7);

  let borrowRate = rBase;
  if (utilization <= targetUtil && targetUtil > 0) {
    borrowRate = rBase + (utilization / targetUtil) * rOne;
  } else if (utilization <= 0.95) {
    borrowRate = rBase + rOne + ((utilization - targetUtil) / Math.max(0.01, 0.95 - targetUtil)) * rTwo;
  } else {
    borrowRate = rBase + rOne + rTwo + ((utilization - 0.95) / 0.05) * rThree;
  }
  borrowRate = Math.min(borrowRate * irMod, 1.5);
  // 15% backstop take rate on Blend v2
  const supplyApy = borrowRate * utilization * 0.85 * 100;

  return {
    totalSuppliedUsdc: Number(totalSuppliedUsdc.toFixed(2)),
    totalBorrowedUsdc: Number(totalBorrowedUsdc.toFixed(2)),
    utilizationPercent: Number((utilization * 100).toFixed(2)),
    estimatedSupplyApyPercent: Number(supplyApy.toFixed(2)),
    bRate,
  };
}

interface SmartAccountBalancePayload {
  accountId: string | null;
  balances: Record<string, string>;
  usdValues: Record<string, string>;
  usdPrices: Record<string, number>;
  totalUsdBalance: string;
  oracleProvider: string;
  oracleFetchedAt: string;
}

const BALANCE_CACHE_TTL_MS = 30_000;
const balanceCache = new Map<
  string,
  { expiresAt: number; payload: SmartAccountBalancePayload }
>();

const BLEND_CACHE_TTL_MS = 60_000;
let blendPoolCache: { expiresAt: number; payload: Record<string, unknown> } | null = null;

export async function integrationsRoutes(app: FastifyInstance): Promise<void> {
  // === 0. Live On-Chain Smart Account Token Balances (USDC / EURC / PYUSD -> Combined USD via Reflector Oracle) ===
  app.get("/v1/smart-account/balances", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const accountId = user.smartAccountId || user.stellarAddress;
    if (!accountId) {
      const oracle = await getReflectorOracleRates().catch(() => null);
      return reply.send({
        accountId: null,
        balances: { USDC: "0.00", EURC: "0.00", PYUSD: "0.00" },
        usdValues: { USDC: "0.00", EURC: "0.00", PYUSD: "0.00" },
        usdPrices: {
          USDC: oracle?.rates.USDC?.usdPrice ?? 1,
          EURC: oracle?.rates.EURC?.usdPrice ?? oracle?.rates.EUR?.usdPrice ?? 1,
          PYUSD: oracle?.rates.PYUSD?.usdPrice ?? 1,
        },
        totalUsdBalance: "0.00",
        oracleProvider: oracle?.provider ?? "Reflector SEP-40 (Soroban)",
        oracleFetchedAt: oracle?.fetchedAt ?? new Date().toISOString(),
      });
    }

    const query = request.query as { refresh?: string };
    const bypassCache = query.refresh === "true";
    const cached = balanceCache.get(accountId);
    if (!bypassCache && cached && cached.expiresAt > Date.now()) {
      return reply.send(cached.payload);
    }

    const { server, networkPassphrase } = getSorobanRpc();
    const numericBalances: Record<string, number> = {};
    const balances: Record<string, string> = {};

    const [oracleSnapshot] = await Promise.all([
      getReflectorOracleRates(),
      ...SUPPORTED_SETTLEMENT_ASSETS.map(async (symbol) => {
        const meta = SETTLEMENT_ASSETS[symbol];
        const sacId =
          meta.sacAddress || new Asset(meta.symbol, meta.issuer).contractId(networkPassphrase);
        try {
          const token = new Contract(sacId);
          const tx = new TransactionBuilder(new Account(SIM_SOURCE, "0"), {
            fee: "100",
            networkPassphrase,
          })
            .addOperation(token.call("balance", new Address(accountId).toScVal()))
            .setTimeout(30)
            .build();
          const sim = await server.simulateTransaction(tx);
          if (rpc.Api.isSimulationSuccess(sim) && sim.result?.retval) {
            const raw = BigInt(scValToNative(sim.result.retval));
            const amount = Number(raw) / 10_000_000;
            numericBalances[symbol] = amount;
            balances[symbol] = amount.toFixed(2);
          } else {
            numericBalances[symbol] = 0;
            balances[symbol] = "0.00";
          }
        } catch {
          numericBalances[symbol] = 0;
          balances[symbol] = "0.00";
        }
      }),
    ]);

    const usdPrices: Record<string, number> = {};
    const usdValues: Record<string, string> = {};
    let totalUsd = 0;

    for (const symbol of SUPPORTED_SETTLEMENT_ASSETS) {
      const rate =
        oracleSnapshot.rates[symbol]?.usdPrice ??
        (symbol === "EURC" ? oracleSnapshot.rates.EUR?.usdPrice : undefined) ??
        1;
      const tokenAmount = numericBalances[symbol] ?? 0;
      const usdAmount = tokenAmount * rate;
      usdPrices[symbol] = Number(rate.toFixed(6));
      usdValues[symbol] = usdAmount.toFixed(2);
      totalUsd += usdAmount;
    }

    const payload: SmartAccountBalancePayload = {
      accountId,
      balances,
      usdValues,
      usdPrices,
      totalUsdBalance: totalUsd.toFixed(2),
      oracleProvider: oracleSnapshot.provider,
      oracleFetchedAt: oracleSnapshot.fetchedAt,
    };
    balanceCache.set(accountId, {
      expiresAt: Date.now() + BALANCE_CACHE_TTL_MS,
      payload,
    });
    return reply.send(payload);
  });

  // === 1. Reflector SEP-40 Live On-Chain Price Oracle ===
  app.get("/v1/oracle/rates", async (_request, reply) => {
    const snapshot = await getReflectorOracleRates();
    return reply.send(snapshot);
  });

  // === 2. Cryptographic Compliance Attestation (Salted SHA-256 Commitment + HMAC) ===
  app.post("/v1/tasks/:id/zk-proof", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task) return reply.code(404).send({ error: "Task not found" });
    if (user.defaultRole !== "worker" || task.workerId !== user.id) {
      return reply
        .code(403)
        .send({ error: "Only the assigned Worker can seal a compliance attestation" });
    }
    if (!task.reportHash) {
      return reply
        .code(400)
        .send({ error: "Generate the x402 AI Audit Report before sealing a compliance attestation" });
    }

    try {
      const zkProof = generateZkComplianceProof({
        taskId: task.id,
        invoiceData: task.invoiceData,
        ledgerData: task.ledgerData,
        summary: task.reconciliationSummary,
        checklist: task.checklist,
        reportHash: task.reportHash,
      });

      const [updated] = await db
        .update(reconciliationTasks)
        .set({ zkProof, updatedAt: new Date() })
        .where(eq(reconciliationTasks.id, id))
        .returning();

      return reply.send({ task: updated, zkProof });
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : "Compliance attestation failed",
      });
    }
  });

  app.post("/v1/tasks/:id/zk-verify", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [task] = await db
      .select()
      .from(reconciliationTasks)
      .where(eq(reconciliationTasks.id, id))
      .limit(1);

    if (!task || !task.zkProof) {
      return reply.code(404).send({ error: "No compliance attestation found for this task" });
    }
    if (task.creatorId !== user.id && task.workerId !== user.id) {
      return reply.code(403).send({ error: "Forbidden" });
    }

    const result = verifyZkComplianceProof(task.zkProof, task.id);
    return reply.send({ ...result, proof: task.zkProof });
  });

  // === 3. Circle CCTP Cross-Chain Bridge (Stellar Domain 27) ===
  app.get("/v1/integrations/cctp/config", async (_request, reply) => {
    return reply.send({
      network: config.STELLAR_NETWORK,
      ...CCTP_CONFIG,
    });
  });

  app.get("/v1/integrations/cctp/attestation", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const query = request.query as { sourceDomain?: string; txHash?: string };
    const sourceDomain = Number(query.sourceDomain ?? "0");
    const txHash = (query.txHash || "").trim();

    if (!Number.isInteger(sourceDomain) || !txHash) {
      return reply.code(400).send({ error: "sourceDomain and txHash are required" });
    }

    const url = `${CCTP_CONFIG.irisApiUrl}/v2/messages/${sourceDomain}?transactionHash=${encodeURIComponent(txHash)}`;
    const res = await fetch(url);
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return reply.code(res.status).send({
        error:
          (typeof data.error === "string" && data.error) ||
          `Circle Iris API returned ${res.status}`,
      });
    }
    return reply.send(data);
  });

  app.post("/v1/integrations/cctp/receive-xdr", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const parsed = cctpReceiveSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid CCTP receive payload" });
    }

    const { server, networkPassphrase } = getSorobanRpc();
    const account = await server.getAccount(parsed.data.signerAddress);
    const contract = new Contract(CCTP_CONFIG.messageTransmitter);

    const msgBytes = Buffer.from(parsed.data.messageHex.replace(/^0x/i, ""), "hex");
    const attBytes = Buffer.from(parsed.data.attestationHex.replace(/^0x/i, ""), "hex");

    const tx = new TransactionBuilder(account, {
      fee: "100000",
      networkPassphrase,
    })
      .addOperation(
        contract.call(
          "receive_message",
          new Address(parsed.data.signerAddress).toScVal(),
          xdr.ScVal.scvBytes(msgBytes),
          xdr.ScVal.scvBytes(attBytes)
        )
      )
      .setTimeout(120)
      .build();

    const prepared = await server.prepareTransaction(tx);
    return reply.send({
      unsignedTransaction: prepared.toXDR(),
      contractId: CCTP_CONFIG.messageTransmitter,
    });
  });

  app.post("/v1/integrations/cctp/relay-receive", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;
    if (!config.RELAYER_SECRET_KEY) {
      return reply.code(503).send({ error: "Verifai gasless relayer is not configured" });
    }

    const parsed = cctpRelayReceiveSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Valid messageHex and attestationHex are required" });
    }

    try {
      const { server, networkPassphrase, rpcUrl } = getSorobanRpc();
      const relayerKeypair = Keypair.fromSecret(config.RELAYER_SECRET_KEY);
      const account = await server.getAccount(relayerKeypair.publicKey());
      const contract = new Contract(CCTP_CONFIG.messageTransmitter);

      const msgBytes = Buffer.from(parsed.data.messageHex.replace(/^0x/i, ""), "hex");
      const attBytes = Buffer.from(parsed.data.attestationHex.replace(/^0x/i, ""), "hex");

      const tx = new TransactionBuilder(account, {
        fee: "100000",
        networkPassphrase,
      })
        .addOperation(
          contract.call(
            "receive_message",
            new Address(relayerKeypair.publicKey()).toScVal(),
            xdr.ScVal.scvBytes(msgBytes),
            xdr.ScVal.scvBytes(attBytes)
          )
        )
        .setTimeout(120)
        .build();

      const prepared = await server.prepareTransaction(tx);
      prepared.sign(relayerKeypair);

      const sendRes = await server.sendTransaction(prepared);
      if (sendRes.status === "ERROR") {
        return reply.code(400).send({
          error: "Soroban CCTP receive_message rejected on-chain (already minted or invalid attestation)",
        });
      }

      await pollSorobanTxRaw(rpcUrl, sendRes.hash);
      return reply.send({
        status: "SUCCESS",
        hash: sendRes.hash,
        contractId: CCTP_CONFIG.messageTransmitter,
      });
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : "Failed to relay CCTP receive_message on Stellar",
      });
    }
  });

  // === 4. Blend v2.1 Live Yield Pool ===
  app.get("/v1/integrations/blend/pool", async (_request, reply) => {
    if (blendPoolCache && blendPoolCache.expiresAt > Date.now()) {
      return reply.send(blendPoolCache.payload);
    }

    const { server, networkPassphrase } = getSorobanRpc();
    const pool = new Contract(BLEND_CONFIG.poolId);

    const fetchReserve = async (assetContract: string): Promise<Record<string, unknown> | null> => {
      try {
        const tx = new TransactionBuilder(new Account(SIM_SOURCE, "0"), {
          fee: "100",
          networkPassphrase,
        })
          .addOperation(pool.call("get_reserve", new Address(assetContract).toScVal()))
          .setTimeout(30)
          .build();
        const sim = await server.simulateTransaction(tx);
        if (rpc.Api.isSimulationSuccess(sim) && sim.result?.retval) {
          const raw = scValToNative(sim.result.retval) as Record<string, unknown>;
          return JSON.parse(
            JSON.stringify(raw, (_k, v) => (typeof v === "bigint" ? v.toString() : v))
          ) as Record<string, unknown>;
        }
      } catch {
        // Ignore single reserve read failure
      }
      return null;
    };

    const [usdcReserve, xlmReserve] = await Promise.all([
      fetchReserve(BLEND_CONFIG.usdcReserveContract),
      fetchReserve(BLEND_CONFIG.xlmReserveContract),
    ]);

    const metrics = computeBlendMetrics(usdcReserve);
    const xlmMetrics = computeBlendMetrics(xlmReserve);
    const payload = {
      network: config.STELLAR_NETWORK,
      poolId: BLEND_CONFIG.poolId,
      xlmReserveContract: BLEND_CONFIG.xlmReserveContract,
      usdcReserveContract: BLEND_CONFIG.usdcReserveContract,
      backstopId: BLEND_CONFIG.backstopId,
      reserve: usdcReserve,
      metrics,
      xlmMetrics,
    };
    blendPoolCache = {
      expiresAt: Date.now() + BLEND_CACHE_TTL_MS,
      payload,
    };
    return reply.send(payload);
  });

  app.get("/v1/integrations/blend/position", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const accountId = user.smartAccountId || user.stellarAddress;
    if (!accountId) {
      return reply.send({
        accountId: null,
        walletXlm: "0.00",
        suppliedXlm: "0.00",
        walletBlendUsdc: "0.00",
        suppliedUsdc: "0.00",
      });
    }

    const { server, networkPassphrase } = getSorobanRpc();
    const pool = new Contract(BLEND_CONFIG.poolId);
    const xlmToken = new Contract(BLEND_CONFIG.xlmReserveContract);
    const usdcToken = new Contract(BLEND_CONFIG.usdcReserveContract);
    const userScVal = new Address(accountId).toScVal();

    const readTokenBalance = async (token: Contract): Promise<number> => {
      try {
        const tx = new TransactionBuilder(new Account(SIM_SOURCE, "0"), {
          fee: "100",
          networkPassphrase,
        })
          .addOperation(token.call("balance", userScVal))
          .setTimeout(30)
          .build();
        const sim = await server.simulateTransaction(tx);
        if (rpc.Api.isSimulationSuccess(sim) && sim.result?.retval) {
          return Number(BigInt(scValToNative(sim.result.retval))) / 1e7;
        }
      } catch {
        // Return 0 on failure
      }
      return 0;
    };

    const readReserveMeta = async (
      assetContract: string,
      fallbackIndex: number
    ): Promise<{ index: number; bRate: number }> => {
      try {
        const sim = await server.simulateTransaction(
          new TransactionBuilder(new Account(SIM_SOURCE, "0"), {
            fee: "100",
            networkPassphrase,
          })
            .addOperation(pool.call("get_reserve", new Address(assetContract).toScVal()))
            .setTimeout(30)
            .build()
        );
        if (rpc.Api.isSimulationSuccess(sim) && sim.result?.retval) {
          const r = scValToNative(sim.result.retval) as {
            config?: { index?: number };
            data?: { b_rate?: bigint | number };
          };
          return {
            index: typeof r.config?.index === "number" ? r.config.index : fallbackIndex,
            bRate: r.data?.b_rate !== undefined ? Number(r.data.b_rate) / 1e12 : 1,
          };
        }
      } catch {
        // Fallback
      }
      return { index: fallbackIndex, bRate: 1 };
    };

    const [walletXlm, walletBlendUsdc, posSim, xlmMeta, usdcMeta] = await Promise.all([
      readTokenBalance(xlmToken),
      readTokenBalance(usdcToken),
      server
        .simulateTransaction(
          new TransactionBuilder(new Account(SIM_SOURCE, "0"), {
            fee: "100",
            networkPassphrase,
          })
            .addOperation(pool.call("get_positions", userScVal))
            .setTimeout(30)
            .build()
        )
        .catch(() => null),
      readReserveMeta(BLEND_CONFIG.xlmReserveContract, 0),
      readReserveMeta(BLEND_CONFIG.usdcReserveContract, 3),
    ]);

    let suppliedXlm = 0;
    let suppliedUsdc = 0;

    if (posSim && rpc.Api.isSimulationSuccess(posSim) && posSim.result?.retval) {
      const pos = scValToNative(posSim.result.retval) as {
        supply?: Record<string, bigint | number>;
        collateral?: Record<string, bigint | number>;
      };
      const rawXlmB =
        Number(pos.supply?.[String(xlmMeta.index)] ?? 0) +
        Number(pos.collateral?.[String(xlmMeta.index)] ?? 0);
      const rawUsdcB =
        Number(pos.supply?.[String(usdcMeta.index)] ?? 0) +
        Number(pos.collateral?.[String(usdcMeta.index)] ?? 0);
      suppliedXlm = (rawXlmB * xlmMeta.bRate) / 1e7;
      suppliedUsdc = (rawUsdcB * usdcMeta.bRate) / 1e7;
    }

    return reply.send({
      accountId,
      walletXlm: walletXlm.toFixed(2),
      suppliedXlm: suppliedXlm.toFixed(2),
      walletBlendUsdc: walletBlendUsdc.toFixed(2),
      suppliedUsdc: suppliedUsdc.toFixed(2),
    });
  });

  app.post("/v1/integrations/blend/faucet", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;
    if (config.STELLAR_NETWORK !== "testnet") {
      return reply.code(400).send({ error: "Testnet XLM funding is only available on Testnet" });
    }
    const accountId = user.smartAccountId || user.stellarAddress;
    if (!accountId) {
      return reply.code(400).send({ error: "Activate your Passkey Smart Account first" });
    }
    if (!config.RELAYER_SECRET_KEY) {
      return reply.code(503).send({ error: "Verifai gasless relayer is not configured" });
    }

    try {
      const { server, networkPassphrase, rpcUrl } = getSorobanRpc();
      const relayerKeypair = Keypair.fromSecret(config.RELAYER_SECRET_KEY);
      const account = await server.getAccount(relayerKeypair.publicKey());
      const xlmToken = new Contract(BLEND_CONFIG.xlmReserveContract);
      const transferStroops = BigInt(50 * 10_000_000);

      const tx = new TransactionBuilder(account, {
        fee: "100000",
        networkPassphrase,
      })
        .addOperation(
          xlmToken.call(
            "transfer",
            new Address(relayerKeypair.publicKey()).toScVal(),
            new Address(accountId).toScVal(),
            nativeToScVal(transferStroops, { type: "i128" })
          )
        )
        .setTimeout(120)
        .build();

      const prepared = await server.prepareTransaction(tx);
      prepared.sign(relayerKeypair);
      const sendRes = await server.sendTransaction(prepared);
      if (sendRes.status === "ERROR") {
        return reply.code(400).send({ error: "Testnet XLM transfer to Smart Account failed" });
      }
      await pollSorobanTxRaw(rpcUrl, sendRes.hash);
      return reply.send({
        status: "SUCCESS",
        hash: sendRes.hash,
        asset: "XLM",
        amount: "50.00",
      });
    } catch (err) {
      return reply.code(502).send({
        error: err instanceof Error ? err.message : "Failed to fund Testnet XLM for Blend",
      });
    }
  });

  app.post("/v1/integrations/blend/supply-xdr", async (request, reply) => {
    const user = await requireAuth(request, reply);
    if (!user) return;

    const parsed = blendSupplySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Valid signerAddress and amountUsdc are required" });
    }

    const { server, networkPassphrase } = getSorobanRpc();
    const account = await server.getAccount(parsed.data.signerAddress);
    const pool = new Contract(BLEND_CONFIG.poolId);
    const userAddr = new Address(parsed.data.signerAddress);
    const rawStroops = BigInt(Math.round(parsed.data.amountUsdc * 10_000_000));

    // Blend v2 Request { request_type: 0 (Supply), address: asset, amount: i128 }
    const supplyRequest = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("address"),
        val: new Address(BLEND_CONFIG.usdcReserveContract).toScVal(),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("amount"),
        val: nativeToScVal(rawStroops, { type: "i128" }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("request_type"),
        val: nativeToScVal(0, { type: "u32" }),
      }),
    ]);

    const tx = new TransactionBuilder(account, {
      fee: "100000",
      networkPassphrase,
    })
      .addOperation(
        pool.call(
          "submit",
          userAddr.toScVal(),
          userAddr.toScVal(),
          userAddr.toScVal(),
          xdr.ScVal.scvVec([supplyRequest])
        )
      )
      .setTimeout(120)
      .build();

    const prepared = await server.prepareTransaction(tx);
    return reply.send({
      unsignedTransaction: prepared.toXDR(),
      poolId: BLEND_CONFIG.poolId,
      usdcReserveContract: BLEND_CONFIG.usdcReserveContract,
    });
  });
}
