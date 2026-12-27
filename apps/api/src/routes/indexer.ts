import type { FastifyInstance } from "fastify";
import {
  Address,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  hash,
  rpc as StellarRpc,
  xdr,
} from "@stellar/stellar-sdk";
import { eq } from "drizzle-orm";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { verifaiUsers } from "../db/schema.js";

const DEFAULT_DEPLOYER_SEED = "openzeppelin-smart-account-kit";
const DEFAULT_TESTNET_WASM =
  "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";

interface BirthRecord {
  contractId: string;
  birthWasmHash: string;
  creationTransactionHash: string;
  creationLedger: number;
}

const birthCache = new Map<string, BirthRecord>();
let lastRelayerScanAt = 0;
const RELAYER_SCAN_COOLDOWN_MS = 10_000;

const getSorobanRpcUrl = (): string => {
  return (
    process.env.STELLAR_RPC_URL ||
    (config.STELLAR_NETWORK === "mainnet"
      ? "https://mainnet.sorobanrpc.com"
      : "https://soroban-testnet.stellar.org")
  );
};

const getNetworkPassphrase = (): string => {
  return config.STELLAR_NETWORK === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
};

const deriveSmartAccountContractId = (credentialIdBytes: Buffer): string => {
  const networkPassphrase = getNetworkPassphrase();
  const deployerKeypair = Keypair.fromRawEd25519Seed(
    hash(Buffer.from(DEFAULT_DEPLOYER_SEED, "utf8"))
  );
  const salt = hash(credentialIdBytes);
  const preimage = xdr.ContractIdPreimage.contractIdPreimageFromAddress(
    new xdr.ContractIdPreimageFromAddress({
      address: Address.fromString(deployerKeypair.publicKey()).toScAddress(),
      salt,
    })
  );
  const hashPreimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(Buffer.from(networkPassphrase, "utf8")),
      contractIdPreimage: preimage,
    })
  );
  return StrKey.encodeContract(hash(hashPreimage.toXDR()));
};

const scanRelayerDeployments = async (force = false): Promise<void> => {
  if (!config.RELAYER_SECRET_KEY) return;
  if (!force && Date.now() - lastRelayerScanAt < RELAYER_SCAN_COOLDOWN_MS) {
    return;
  }
  lastRelayerScanAt = Date.now();

  const relayerPub = Keypair.fromSecret(config.RELAYER_SECRET_KEY).publicKey();
  const horizonBase = config.STELLAR_HORIZON_URL.replace(/\/+$/, "");
  const networkPassphrase = getNetworkPassphrase();
  const networkId = hash(Buffer.from(networkPassphrase, "utf8"));

  let nextUrl: string | null =
    `${horizonBase}/accounts/${encodeURIComponent(relayerPub)}/transactions?order=desc&limit=100`;

  for (let page = 0; page < 3 && nextUrl; page += 1) {
    const res = await fetch(nextUrl).catch(() => null);
    if (!res || !res.ok) break;
    const json = (await res.json().catch(() => null)) as {
      _embedded?: {
        records?: Array<{
          hash: string;
          ledger: number;
          successful: boolean;
          envelope_xdr: string;
        }>;
      };
      _links?: { next?: { href?: string } };
    } | null;

    const records = json?._embedded?.records ?? [];
    if (records.length === 0) break;

    for (const txRecord of records) {
      if (!txRecord.successful || !txRecord.envelope_xdr) continue;
      try {
        const parsed = TransactionBuilder.fromXDR(txRecord.envelope_xdr, networkPassphrase);
        const inner = "innerTransaction" in parsed ? parsed.innerTransaction : parsed;
        for (const op of inner.operations) {
          if (
            op.type !== "invokeHostFunction" ||
            op.func.switch().name !== "hostFunctionTypeCreateContractV2"
          ) {
            continue;
          }
          const create = op.func.createContractV2();
          const preimage = create.contractIdPreimage();
          if (preimage.switch().name !== "contractIdPreimageFromAddress") continue;

          const hashPreimage = xdr.HashIdPreimage.envelopeTypeContractId(
            new xdr.HashIdPreimageContractId({
              networkId,
              contractIdPreimage: preimage,
            })
          );
          const contractId = StrKey.encodeContract(hash(hashPreimage.toXDR()));
          const exec = create.executable();
          if (exec.switch().name !== "contractExecutableWasm") continue;
          const birthWasmHash = exec.wasmHash().toString("hex").toLowerCase();

          birthCache.set(contractId, {
            contractId,
            birthWasmHash,
            creationTransactionHash: txRecord.hash.toLowerCase(),
            creationLedger: Number(txRecord.ledger),
          });
        }
      } catch {
        // Ignore non-CreateContractV2 envelopes
      }
    }

    nextUrl = json?._links?.next?.href ?? null;
  }
};

const fetchCurrentWasmHash = async (
  rpcServer: StellarRpc.Server,
  contractId: string
): Promise<string | null> => {
  try {
    const entry = await rpcServer.getContractData(
      contractId,
      xdr.ScVal.scvLedgerKeyContractInstance()
    );
    const exec = entry.val.contractData().val().instance().executable();
    if (exec.switch().name === "contractExecutableWasm") {
      return exec.wasmHash().toString("hex").toLowerCase();
    }
  } catch {
    // Contract instance not found
  }
  return null;
};

export async function indexerRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/indexer", async (_request, reply) => {
    return reply.send({ status: "ok", schema: 2 });
  });

  app.get("/v1/indexer/", async (_request, reply) => {
    return reply.send({ status: "ok", schema: 2 });
  });

  app.get("/v1/indexer/api/contract/:contractId", async (_request, reply) => {
    // Returning 404 instructs smart-account-kit to probe live context rules directly on Soroban RPC
    return reply.code(404).send({ error: "Not indexed; probe live Soroban RPC" });
  });

  app.get("/v1/indexer/api/lookup/:credentialIdHex", async (request, reply) => {
    const { credentialIdHex } = request.params as { credentialIdHex: string };
    const normalizedHex = (credentialIdHex || "").toLowerCase().replace(/^0x/, "");
    if (!/^[0-9a-f]+$/.test(normalizedHex) || normalizedHex.length % 2 !== 0) {
      return reply.code(400).send({ error: "Invalid hex credentialId" });
    }

    const credBytes = Buffer.from(normalizedHex, "hex");
    const base64UrlCred = credBytes.toString("base64url");
    const derivedContractId = deriveSmartAccountContractId(credBytes);

    // Also look up matching registered user in DB (if any)
    const [matchedUser] = await db
      .select({ smartAccountId: verifaiUsers.smartAccountId })
      .from(verifaiUsers)
      .where(eq(verifaiUsers.passkeyCredentialId, base64UrlCred))
      .limit(1);

    const targetContractId = matchedUser?.smartAccountId || derivedContractId;

    // Ensure birth metadata is cached from Relayer Horizon history
    if (!birthCache.has(targetContractId)) {
      await scanRelayerDeployments(true);
    }

    const rpcServer = new StellarRpc.Server(getSorobanRpcUrl());
    const latestLedgerRes = await rpcServer.getLatestLedger();
    const latestLedger = Number(latestLedgerRes.sequence);

    const birth = birthCache.get(targetContractId);
    if (!birth) {
      return reply.send({
        schema: 2,
        complete: true,
        indexed_through_ledger: latestLedger,
        credentialId: normalizedHex,
        count: 0,
        contracts: [],
      });
    }

    const currentWasmHash =
      (await fetchCurrentWasmHash(rpcServer, targetContractId)) ||
      birth.birthWasmHash ||
      DEFAULT_TESTNET_WASM;

    return reply.send({
      schema: 2,
      complete: true,
      indexed_through_ledger: Math.max(latestLedger, birth.creationLedger),
      credentialId: normalizedHex,
      count: 1,
      contracts: [
        {
          contract_id: birth.contractId,
          context_rule_count: 1,
          external_signer_count: 1,
          delegated_signer_count: 0,
          native_signer_count: 0,
          first_seen_ledger: birth.creationLedger,
          last_seen_ledger: Math.max(latestLedger, birth.creationLedger),
          context_rule_ids: [0],
          birth_wasm_hash: birth.birthWasmHash,
          creation_transaction_hash: birth.creationTransactionHash,
          creation_ledger: birth.creationLedger,
          current_wasm_hash: currentWasmHash,
          derived_address: birth.contractId === derivedContractId,
          collision: false,
          incomplete: false,
        },
      ],
    });
  });
}
