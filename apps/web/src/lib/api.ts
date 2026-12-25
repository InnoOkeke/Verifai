export const getApiUrl = (): string => {
  const url = process.env.NEXT_PUBLIC_API_URL;
  if (!url) {
    throw new Error("NEXT_PUBLIC_API_URL environment variable is not configured");
  }
  return url.replace(/\/+$/, "");
};

export interface ApiError extends Error {
  status?: number;
  payload?: unknown;
}

export const apiFetch = async <T>(
  path: string,
  options: RequestInit = {}
): Promise<T> => {
  const baseUrl = getApiUrl();
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      typeof data.error === "string"
        ? data.error
        : `Request failed (${res.status})`;
    const err: ApiError = new Error(message);
    err.status = res.status;
    err.payload = data;
    throw err;
  }
  return data as T;
};

export interface User {
  id: string;
  email: string;
  name: string;
  stellarAddress: string | null;
  smartAccountId: string | null;
  defaultRole: string;
}

export type SupportedSettlementAsset = "USDC" | "EURC" | "PYUSD";

export interface SettlementAssetMeta {
  symbol: SupportedSettlementAsset;
  name: string;
  fiatPeg: "USD" | "EUR";
  issuer: string;
  sacAddress?: string;
}

export interface EscrowPlatformConfig {
  network: "testnet" | "mainnet";
  platformAddress: string;
  disputeResolverAddress: string;
  platformFeePercent: number;
  usdcTrustlineAddress: string;
  usdcSymbol: string;
  assets: Record<SupportedSettlementAsset, SettlementAssetMeta>;
}

export interface OraclePricePoint {
  symbol: string;
  usdPrice: number;
  timestamp: number;
  oracleContract: string;
}

export interface OracleSnapshot {
  provider: string;
  network: string;
  fetchedAt: string;
  rates: Record<string, OraclePricePoint>;
}

export interface ZkComplianceProof {
  scheme: string;
  circuitName: string;
  circuitHash: string;
  generatedAt: string;
  publicInputs: {
    taskIdHash: string;
    requiredChecklistMask: string;
    checklistPassed: boolean;
    unresolvedDiscrepancies: number;
    proofCommitment: string;
  };
  attestationSignature: string;
}

export interface CctpConfigResponse {
  network: string;
  stellarDomain: number;
  irisApiUrl: string;
  tokenMessengerMinter: string;
  messageTransmitter: string;
  cctpForwarder: string;
  supportedSourceDomains: Array<{ domain: number; name: string }>;
}

export interface BlendPoolResponse {
  network: string;
  poolId: string;
  usdcReserveContract: string;
  backstopId: string;
  reserve: Record<string, unknown> | null;
}

export interface LineItem {
  id: string;
  date: string;
  counterparty: string;
  description: string;
  amount: number;
  currency: string;
  reference?: string;
}

export interface DiscrepancyItem {
  id: string;
  type: string;
  severity: "high" | "medium" | "low";
  invoiceRef?: string;
  ledgerRef?: string;
  invoiceAmount?: number;
  ledgerAmount?: number;
  delta?: number;
  explanation: string;
  resolved: boolean;
  workerNote?: string;
}

export interface ReconciliationSummary {
  totalInvoices: number;
  totalLedgerRows: number;
  invoiceTotalAmount: number;
  ledgerTotalAmount: number;
  netVariance: number;
  matchedCount: number;
  discrepancies: DiscrepancyItem[];
}

export interface ChecklistItem {
  id: string;
  label: string;
  completed: boolean;
  note?: string;
}

export interface ReconciliationTask {
  id: string;
  creatorId: string;
  workerId: string | null;
  title: string;
  vertical: string;
  description: string;
  bountyUsdc: string;
  bountyAsset: SupportedSettlementAsset;
  status: string;
  invoiceFilename: string;
  ledgerFilename: string;
  invoiceData: LineItem[];
  ledgerData: LineItem[];
  reconciliationSummary: ReconciliationSummary;
  checklist: ChecklistItem[];
  reportMarkdown: string | null;
  reportHash: string | null;
  zkProof: ZkComplianceProof | null;
  oracleSnapshot: OracleSnapshot | null;
  x402TxHash: string | null;
  x402VerifiedAt: string | null;
  escrowContractId: string | null;
  escrowEngagementId: string | null;
  escrowStatus: string | null;
  lastTxHash: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CopilotMessage {
  id: string;
  taskId: string;
  sender: "worker" | "copilot";
  content: string;
  createdAt: string;
}
