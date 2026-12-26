import {
  Address,
  FeeBumpTransaction,
  Networks,
  TransactionBuilder,
  scValToNative,
} from "@stellar/stellar-sdk";
import { config } from "../config.js";

interface HorizonTx {
  id: string;
  successful: boolean;
  memo?: string;
}

interface HorizonOperation {
  type: string;
  to?: string;
  from?: string;
  amount?: string;
  asset_type?: string;
  asset_code?: string;
  asset_issuer?: string;
}

const getSorobanRpcUrl = (): string => {
  return config.STELLAR_NETWORK === "mainnet"
    ? "https://mainnet.sorobanrpc.com"
    : "https://soroban-testnet.stellar.org";
};

const getNetworkPassphrase = (): string => {
  return config.STELLAR_NETWORK === "mainnet" ? Networks.PUBLIC : Networks.TESTNET;
};

async function verifySorobanUsdcTransfer(
  txHash: string
): Promise<{ verified: boolean; paidAmount: string; asset: string } | null> {
  const rpcRes = await fetch(getSorobanRpcUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getTransaction",
      params: { hash: txHash },
    }),
  });
  if (!rpcRes.ok) {
    return null;
  }
  const rpcJson = (await rpcRes.json().catch(() => ({}))) as {
    result?: { status?: string; envelopeXdr?: string };
  };
  if (rpcJson.result?.status !== "SUCCESS" || !rpcJson.result.envelopeXdr) {
    return null;
  }

  const parsed = TransactionBuilder.fromXDR(rpcJson.result.envelopeXdr, getNetworkPassphrase());
  const inner = parsed instanceof FeeBumpTransaction ? parsed.innerTransaction : parsed;
  const minStroops = BigInt(Math.round(config.X402_PRICE_USDC * 10_000_000));

  for (const op of inner.operations) {
    if (op.type !== "invokeHostFunction") continue;
    if (op.func.switch().name !== "hostFunctionTypeInvokeContract") continue;
    const invoke = op.func.invokeContract();
    const contractId = Address.fromScAddress(invoke.contractAddress()).toString();
    const fnName = invoke.functionName().toString();
    if (contractId !== config.STELLAR_USDC_SAC || fnName !== "transfer") continue;

    const args = invoke.args();
    if (args.length < 3) continue;
    const toAddr = String(scValToNative(args[1]));
    const amountRaw = BigInt(scValToNative(args[2]));
    if (toAddr === config.X402_RECEIVER_ADDRESS && amountRaw >= minStroops) {
      return {
        verified: true,
        paidAmount: (Number(amountRaw) / 10_000_000).toFixed(2),
        asset: "USDC",
      };
    }
  }
  return null;
}

export async function verifyX402Payment(params: {
  txHash: string;
  expectedMemo?: string;
}): Promise<{ verified: boolean; paidAmount: string; asset: string }> {
  // 1. Check Soroban Smart Account SAC USDC transfer first
  try {
    const sorobanMatch = await verifySorobanUsdcTransfer(params.txHash);
    if (sorobanMatch) {
      return sorobanMatch;
    }
  } catch {
    // Fall through to classic Horizon check
  }

  // 2. Classic Horizon payment verification
  const horizon = config.STELLAR_HORIZON_URL.replace(/\/+$/, "");

  const txRes = await fetch(`${horizon}/transactions/${encodeURIComponent(params.txHash)}`);
  if (!txRes.ok) {
    throw new Error(`Horizon transaction lookup failed (${txRes.status})`);
  }
  const tx = (await txRes.json()) as HorizonTx;
  if (!tx.successful) {
    throw new Error("Stellar transaction was not successful");
  }
  if (params.expectedMemo && tx.memo !== params.expectedMemo) {
    throw new Error("Transaction memo does not match x402 payment nonce");
  }

  const opsRes = await fetch(
    `${horizon}/transactions/${encodeURIComponent(params.txHash)}/operations?limit=20`
  );
  if (!opsRes.ok) {
    throw new Error(`Horizon operations lookup failed (${opsRes.status})`);
  }
  const opsJson = (await opsRes.json()) as {
    _embedded?: { records?: HorizonOperation[] };
  };
  const records = opsJson._embedded?.records ?? [];

  const matchingOp = records.find((op) => {
    if (
      op.type !== "payment" &&
      op.type !== "path_payment_strict_receive" &&
      op.type !== "path_payment_strict_send"
    ) {
      return false;
    }
    if (op.to !== config.X402_RECEIVER_ADDRESS) return false;
    const isUsdc =
      op.asset_code === "USDC" && op.asset_issuer === config.STELLAR_USDC_ISSUER;
    if (!isUsdc) return false;
    const amt = Number(op.amount ?? "0");
    return Number.isFinite(amt) && amt >= config.X402_PRICE_USDC;
  });

  if (!matchingOp) {
    throw new Error(
      `No USDC payment >= ${config.X402_PRICE_USDC} to ${config.X402_RECEIVER_ADDRESS} found in transaction`
    );
  }

  return {
    verified: true,
    paidAmount: matchingOp.amount ?? String(config.X402_PRICE_USDC),
    asset: "USDC",
  };
}
