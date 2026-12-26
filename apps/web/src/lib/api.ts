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

const TOKEN_STORAGE_KEY = "verifai_session_token";

export const getStoredAuthToken = (): string | null => {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
};

export const setStoredAuthToken = (token: string | null): void => {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
};

export const apiFetch = async <T>(
  path: string,
  options: RequestInit = {}
): Promise<T> => {
  const baseUrl = getApiUrl();
  const storedToken = getStoredAuthToken();
  const mergedHeaders: Record<string, string> = {};
  if (options.body !== undefined) {
    mergedHeaders["Content-Type"] = "application/json";
  }
  if (storedToken) {
    mergedHeaders.Authorization = `Bearer ${storedToken}`;
  }
  if (options.headers) {
    const incoming = new Headers(options.headers);
    incoming.forEach((value, key) => {
      mergedHeaders[key] = value;
    });
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    credentials: "include",
    headers: mergedHeaders,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    if (res.status === 401 && path === "/v1/auth/me") {
      setStoredAuthToken(null);
    }
    const message =
      typeof data.error === "string"
        ? data.error
        : `Request failed (${res.status})`;
    const err: ApiError = new Error(message);
    err.status = res.status;
    err.payload = data;
    throw err;
  }

  if (path === "/v1/auth/logout") {
    setStoredAuthToken(null);
  } else if (
    (path === "/v1/auth/login" ||
      path === "/v1/auth/signup" ||
      path === "/v1/auth/passkey/login" ||
      path === "/v1/auth/passkey/register") &&
    typeof data.token === "string" &&
    data.token.length > 0
  ) {
    setStoredAuthToken(data.token);
  }

  return data as T;
};

export const downloadEncryptedDocument = async (
  taskId: string,
  docId: string,
  filename: string
): Promise<void> => {
  const baseUrl = getApiUrl();
  const token = getStoredAuthToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${baseUrl}/v1/tasks/${taskId}/documents/${docId}`, {
    method: "GET",
    credentials: "include",
    headers,
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || `Document download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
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
  trustlessWorkFeeAddress?: string;
  platformFeePercent: number;
  usdcTrustlineAddress: string;
  usdcSacAddress?: string;
  usdcSymbol: string;
  assets: Record<SupportedSettlementAsset, SettlementAssetMeta>;
}

export interface SmartAccountBalancesResponse {
  accountId: string | null;
  balances: Record<SupportedSettlementAsset, string>;
  usdValues?: Record<SupportedSettlementAsset, string>;
  usdPrices?: Record<SupportedSettlementAsset, number>;
  totalUsdBalance?: string;
  oracleProvider?: string;
  oracleFetchedAt?: string;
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

export interface CctpSourceDomain {
  domain: number;
  name: string;
  chainId: number;
  hexChainId: string;
  usdcContract: string;
  tokenMessengerV2: string;
  explorerBase: string;
}

export interface CctpConfigResponse {
  network: string;
  stellarDomain: number;
  irisApiUrl: string;
  tokenMessengerMinter: string;
  messageTransmitter: string;
  cctpForwarder: string;
  supportedSourceDomains: CctpSourceDomain[];
}

export interface BlendPoolMetrics {
  totalSuppliedUsdc: number;
  totalBorrowedUsdc: number;
  utilizationPercent: number;
  estimatedSupplyApyPercent: number;
  bRate: number;
}

export interface BlendPoolResponse {
  network: string;
  poolId: string;
  xlmReserveContract?: string;
  usdcReserveContract: string;
  backstopId: string;
  reserve: Record<string, unknown> | null;
  metrics?: BlendPoolMetrics;
  xlmMetrics?: BlendPoolMetrics;
}

export interface BlendPositionResponse {
  accountId: string | null;
  walletXlm?: string;
  suppliedXlm?: string;
  walletBlendUsdc: string;
  suppliedUsdc: string;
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

export interface TaskDocumentMeta {
  id: string;
  role: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  purgedAt: string | null;
  createdAt: string;
}

export interface ReconciliationTask {
  id: string;
  creatorId: string;
  workerId: string | null;
  title: string;
  vertical: string;
  customVerticalLabel?: string | null;
  deliverableFormat?: string | null;
  deadlineAt?: string | null;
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
  documentsPurgedAt?: string | null;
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
