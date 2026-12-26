import { StrKey } from "@stellar/stellar-sdk";

interface EthereumProvider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

declare global {
  interface Window {
    ethereum?: EthereumProvider;
  }
}

export interface EvmCctpSourceChain {
  domain: number;
  name: string;
  chainId: number;
  hexChainId: string;
  usdcContract: string;
  tokenMessengerV2: string;
  explorerBase: string;
}

const ERC20_APPROVE_SELECTOR = "0x095ea7b3";
// Verified 4-byte Keccak-256 selector for:
// depositForBurn(uint256,uint32,bytes32,address,bytes32,uint256,uint32)
const DEPOSIT_FOR_BURN_V2_SELECTOR = "0x8e0250ee";
const STELLAR_CCTP_DOMAIN = 27;

const padUint256 = (value: bigint): string => {
  return value.toString(16).padStart(64, "0");
};

const padAddress = (address: string): string => {
  const clean = address.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{40}$/.test(clean)) {
    throw new Error(`Invalid EVM address: ${address}`);
  }
  return clean.padStart(64, "0");
};

const padBytes32 = (hex: string): string => {
  const clean = hex.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new Error("Expected 32-byte hex value");
  }
  return clean;
};

export const stellarSmartAccountToBytes32 = (stellarAddress: string): string => {
  const rawBytes = stellarAddress.startsWith("C")
    ? StrKey.decodeContract(stellarAddress)
    : StrKey.decodeEd25519PublicKey(stellarAddress);
  const hex = Array.from(rawBytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `0x${hex}`;
};

const waitForEvmReceipt = async (
  provider: EthereumProvider,
  txHash: string
): Promise<void> => {
  for (let attempt = 0; attempt < 45; attempt += 1) {
    const receipt = (await provider.request({
      method: "eth_getTransactionReceipt",
      params: [txHash],
    })) as { status?: string } | null;

    if (receipt) {
      if (receipt.status === "0x1") {
        return;
      }
      throw new Error(`EVM transaction reverted (${txHash.slice(0, 10)}...)`);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`Timed out waiting for EVM confirmation (${txHash.slice(0, 10)}...)`);
};

export const executeEvmCctpBurnToStellar = async (params: {
  sourceChain: EvmCctpSourceChain;
  amountUsdc: number;
  stellarRecipient: string;
  fastTransfer: boolean;
  onStatus?: (message: string) => void;
}): Promise<{ burnTxHash: string; evmSender: string }> => {
  if (typeof window === "undefined" || !window.ethereum) {
    throw new Error(
      "No EVM wallet detected. Install MetaMask, Rabby, or Coinbase Wallet to burn USDC on the source chain."
    );
  }
  const provider = window.ethereum;

  params.onStatus?.("Connecting EVM wallet...");
  const accounts = (await provider.request({
    method: "eth_requestAccounts",
  })) as string[];
  const evmSender = accounts?.[0];
  if (!evmSender) {
    throw new Error("No EVM wallet account selected");
  }

  params.onStatus?.(`Switching EVM wallet to ${params.sourceChain.name}...`);
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: params.sourceChain.hexChainId }],
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Switch network rejected";
    throw new Error(
      `Please add/switch to ${params.sourceChain.name} (Chain ID ${params.sourceChain.chainId}) in your EVM wallet. (${msg})`
    );
  }

  // EVM USDC uses 6 decimals
  const amountUnits = BigInt(Math.round(params.amountUsdc * 1_000_000));
  if (amountUnits <= BigInt(0)) {
    throw new Error("Enter a valid USDC amount greater than 0");
  }

  // Fast Transfer (1000) allows up to 0.05% maxFee (min 500 = 0.0005 USDC); Standard (2000) uses 0 fee
  const minFinalityThreshold = params.fastTransfer ? BigInt(1000) : BigInt(2000);
  const maxFee = params.fastTransfer
    ? amountUnits / BigInt(1000) > BigInt(500)
      ? amountUnits / BigInt(1000)
      : BigInt(500)
    : BigInt(0);

  // Step 1: ERC-20 approve TokenMessengerV2
  params.onStatus?.(
    `Step 1/2: Approve ${params.amountUsdc} USDC on ${params.sourceChain.name}...`
  );
  const approveData =
    ERC20_APPROVE_SELECTOR +
    padAddress(params.sourceChain.tokenMessengerV2) +
    padUint256(amountUnits);

  const approveTxHash = (await provider.request({
    method: "eth_sendTransaction",
    params: [
      {
        from: evmSender,
        to: params.sourceChain.usdcContract,
        data: approveData,
      },
    ],
  })) as string;

  await waitForEvmReceipt(provider, approveTxHash);

  // Step 2: TokenMessengerV2.depositForBurn targeting Stellar Domain 27
  params.onStatus?.(
    `Step 2/2: Burn ${params.amountUsdc} USDC to Stellar Domain 27...`
  );
  const mintRecipientBytes32 = stellarSmartAccountToBytes32(params.stellarRecipient);
  const zeroBytes32 = "0x" + "00".repeat(32);

  const burnData =
    DEPOSIT_FOR_BURN_V2_SELECTOR +
    padUint256(amountUnits) +
    padUint256(BigInt(STELLAR_CCTP_DOMAIN)) +
    padBytes32(mintRecipientBytes32) +
    padAddress(params.sourceChain.usdcContract) +
    padBytes32(zeroBytes32) +
    padUint256(maxFee) +
    padUint256(minFinalityThreshold);

  const burnTxHash = (await provider.request({
    method: "eth_sendTransaction",
    params: [
      {
        from: evmSender,
        to: params.sourceChain.tokenMessengerV2,
        data: burnData,
      },
    ],
  })) as string;

  await waitForEvmReceipt(provider, burnTxHash);
  return { burnTxHash, evmSender };
};
