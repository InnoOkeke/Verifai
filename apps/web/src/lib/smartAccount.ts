import {
  IndexedDBStorage,
  SmartAccountKit,
  type SmartAccountConfig,
} from "smart-account-kit";
import { Networks } from "@stellar/stellar-sdk";
import { getApiUrl } from "@/lib/api";

const DEFAULT_TESTNET_RPC = "https://soroban-testnet.stellar.org";
const DEFAULT_TESTNET_ACCOUNT_WASM =
  "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
const DEFAULT_TESTNET_WEBAUTHN_VERIFIER =
  "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";

let smartAccountKitInstance: SmartAccountKit | null = null;

const resolveRelayerUrl = (): string => {
  const configured = process.env.NEXT_PUBLIC_SMART_ACCOUNT_RELAYER_URL?.trim();
  const rawUrl = configured && configured.length > 0 ? configured : `${getApiUrl()}/v1/relayer`;
  if (rawUrl.startsWith("/")) {
    return new URL(rawUrl, window.location.origin).toString();
  }
  return rawUrl;
};

const resolveIndexerUrl = (): string => {
  const configured = process.env.NEXT_PUBLIC_SMART_ACCOUNT_INDEXER_URL?.trim();
  const rawUrl = configured && configured.length > 0 ? configured : `${getApiUrl()}/v1/indexer`;
  if (rawUrl.startsWith("/")) {
    return new URL(rawUrl, window.location.origin).toString();
  }
  return rawUrl;
};

export const getSmartAccountKit = (): SmartAccountKit => {
  if (typeof window === "undefined") {
    throw new Error("SmartAccountKit can only be used in a browser environment");
  }
  if (smartAccountKitInstance) {
    return smartAccountKitInstance;
  }

  const isMainnet = process.env.NEXT_PUBLIC_STELLAR_NETWORK === "mainnet";
  const rpcUrl =
    process.env.NEXT_PUBLIC_STELLAR_RPC_URL ??
    (isMainnet ? "https://mainnet.sorobanrpc.com" : DEFAULT_TESTNET_RPC);
  const horizonUrl =
    process.env.NEXT_PUBLIC_STELLAR_HORIZON_URL ??
    (isMainnet ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
  const networkPassphrase = isMainnet ? Networks.PUBLIC : Networks.TESTNET;
  const accountWasmHash =
    process.env.NEXT_PUBLIC_SMART_ACCOUNT_WASM_HASH ?? DEFAULT_TESTNET_ACCOUNT_WASM;
  const webauthnVerifierAddress =
    process.env.NEXT_PUBLIC_WEBAUTHN_VERIFIER_ADDRESS ?? DEFAULT_TESTNET_WEBAUTHN_VERIFIER;
  const relayerUrl = resolveRelayerUrl();
  const indexerUrl = resolveIndexerUrl();

  const config: SmartAccountConfig = {
    rpcUrl,
    horizonUrl,
    networkPassphrase,
    accountWasmHash,
    acceptedWasmHashes: [accountWasmHash],
    acceptedBirthWasmHashes: [accountWasmHash],
    webauthnVerifierAddress,
    relayerUrl,
    indexerUrl,
    rpName: "Verifai",
    storage: new IndexedDBStorage(),
  };

  smartAccountKitInstance = new SmartAccountKit(config);
  return smartAccountKitInstance;
};

export interface PasskeyAccountResult {
  contractId: string;
  credentialId: string;
}

export const createPasskeySmartAccount = async (
  userLabel: string
): Promise<PasskeyAccountResult> => {
  const kit = getSmartAccountKit();
  const displayName = userLabel.trim() || "Verifai User";
  const created = await kit.createWallet("Verifai", displayName, {
    autoSubmit: true,
  });

  if (created.submitResult && !created.submitResult.success) {
    throw new Error(
      created.submitResult.error?.message ?? "Smart account deployment transaction failed"
    );
  }

  return {
    contractId: created.contractId,
    credentialId: created.credentialId,
  };
};

export const connectPasskeySmartAccount = async (): Promise<PasskeyAccountResult> => {
  const kit = getSmartAccountKit();
  const connected = await kit.connectWallet({ prompt: true });
  if (!connected || !connected.contractId || !connected.credentialId) {
    throw new Error("No verified Passkey Smart Account was connected");
  }
  return {
    contractId: connected.contractId,
    credentialId: connected.credentialId,
  };
};
