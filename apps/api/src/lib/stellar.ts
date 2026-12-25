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

export async function verifyX402Payment(params: {
  txHash: string;
  expectedMemo?: string;
}): Promise<{ verified: boolean; paidAmount: string; asset: string }> {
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
    if (op.type !== "payment" && op.type !== "path_payment_strict_receive" && op.type !== "path_payment_strict_send") {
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
