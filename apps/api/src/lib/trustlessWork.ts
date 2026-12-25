import { config } from "../config.js";

async function twRequest<T>(
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>
): Promise<T> {
  const baseUrl = config.TRUSTLESS_WORK_API_URL.replace(/\/+$/, "");
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": config.TRUSTLESS_WORK_API_KEY,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      (typeof data.message === "string" && data.message) ||
      (typeof data.error === "string" && data.error) ||
      `Trustless Work API error (${res.status})`;
    throw new Error(msg);
  }

  return data as T;
}

export interface TwUnsignedTxResponse {
  status: "SUCCESS" | "FAILED";
  unsignedTransaction?: string;
  contractId?: string;
  escrow?: Record<string, unknown>;
}

export async function deploySingleReleaseEscrow(params: {
  signerAddress: string;
  engagementId: string;
  title: string;
  description: string;
  approverAddress: string;
  workerAddress: string;
  amountUsdc: number;
  assetSymbol?: string;
  assetIssuer?: string;
  milestoneDescription: string;
}): Promise<TwUnsignedTxResponse> {
  return twRequest<TwUnsignedTxResponse>("POST", "/deployer/single-release", {
    signer: params.signerAddress,
    engagementId: params.engagementId,
    title: params.title,
    description: params.description,
    roles: {
      approver: params.approverAddress,
      serviceProvider: params.workerAddress,
      platformAddress: config.VERIFAI_PLATFORM_ADDRESS,
      releaseSigner: params.approverAddress,
      disputeResolver: config.VERIFAI_DISPUTE_RESOLVER_ADDRESS,
      receiver: params.workerAddress,
    },
    platformFee: config.VERIFAI_PLATFORM_FEE_PERCENT,
    amount: params.amountUsdc,
    trustline: {
      symbol: params.assetSymbol || "USDC",
      address: params.assetIssuer || config.STELLAR_USDC_ISSUER,
    },
    milestones: [
      {
        description: params.milestoneDescription,
      },
    ],
  });
}

export async function sendSignedEscrowTransaction(
  signedXdr: string
): Promise<TwUnsignedTxResponse & { message?: string }> {
  return twRequest<TwUnsignedTxResponse & { message?: string }>(
    "POST",
    "/helper/send-transaction",
    { signedXdr }
  );
}

export async function fundSingleReleaseEscrow(params: {
  contractId: string;
  signerAddress: string;
  amountUsdc: number;
}): Promise<TwUnsignedTxResponse> {
  return twRequest<TwUnsignedTxResponse>("POST", "/escrow/single-release/fund-escrow", {
    contractId: params.contractId,
    signer: params.signerAddress,
    amount: params.amountUsdc,
  });
}

export async function markMilestoneCompleted(params: {
  contractId: string;
  workerAddress: string;
  evidence: string;
}): Promise<TwUnsignedTxResponse> {
  return twRequest<TwUnsignedTxResponse>(
    "POST",
    "/escrow/single-release/change-milestone-status",
    {
      contractId: params.contractId,
      milestoneIndex: "0",
      newStatus: "completed",
      newEvidence: params.evidence,
      serviceProvider: params.workerAddress,
    }
  );
}

export async function approveMilestone(params: {
  contractId: string;
  approverAddress: string;
}): Promise<TwUnsignedTxResponse> {
  return twRequest<TwUnsignedTxResponse>("POST", "/escrow/single-release/approve-milestone", {
    contractId: params.contractId,
    milestoneIndex: "0",
    approver: params.approverAddress,
  });
}

export async function releaseSingleReleaseFunds(params: {
  contractId: string;
  releaseSignerAddress: string;
}): Promise<TwUnsignedTxResponse> {
  return twRequest<TwUnsignedTxResponse>("POST", "/escrow/single-release/release-funds", {
    contractId: params.contractId,
    releaseSigner: params.releaseSignerAddress,
  });
}

export async function disputeSingleReleaseEscrow(params: {
  contractId: string;
  signerAddress: string;
}): Promise<TwUnsignedTxResponse> {
  return twRequest<TwUnsignedTxResponse>("POST", "/escrow/single-release/dispute-escrow", {
    contractId: params.contractId,
    signer: params.signerAddress,
  });
}

export async function getEscrowByContractId(contractId: string): Promise<Record<string, unknown>> {
  return twRequest<Record<string, unknown>>(
    "GET",
    `/helper/get-escrow?contractId=${encodeURIComponent(contractId)}`
  );
}
