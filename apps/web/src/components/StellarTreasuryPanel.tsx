"use client";

import React, { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import {
  ArrowLeftRight,
  TrendingUp,
  ExternalLink,
  CheckCircle2,
  RefreshCw,
  Droplets,
  Wallet,
} from "lucide-react";
import {
  apiFetch,
  type BlendPoolResponse,
  type BlendPositionResponse,
  type CctpConfigResponse,
  type CctpSourceDomain,
} from "@/lib/api";
import { executeEvmCctpBurnToStellar } from "@/lib/evmCctp";
import {
  supplyBlendWithPasskey,
  withdrawBlendWithPasskey,
} from "@/lib/smartAccountEscrow";
import { signAndSubmitSorobanXdr } from "@/lib/stellarWallet";

interface StellarTreasuryPanelProps {
  userSmartAccountId?: string | null;
  userStellarAddress: string | null;
  defaultAmount: string;
  embedded?: boolean;
  mode?: "cctp" | "blend";
  onBalanceChanged?: () => void;
}

interface IrisMessageEntry {
  message?: string;
  attestation?: string;
  status?: string;
}

interface IrisResponse {
  messages?: IrisMessageEntry[];
}

const DEFAULT_SOURCE_DOMAINS: CctpSourceDomain[] = [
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
];

export const StellarTreasuryPanel = ({
  userSmartAccountId,
  userStellarAddress,
  defaultAmount,
  embedded = false,
  mode,
  onBalanceChanged,
}: StellarTreasuryPanelProps): React.JSX.Element => {
  const [activeTab, setActiveTab] = useState<"cctp" | "blend">(mode ?? "cctp");
  const currentTab = mode ?? activeTab;

  const [cctpConfig, setCctpConfig] = useState<CctpConfigResponse | null>(null);
  const [blendPool, setBlendPool] = useState<BlendPoolResponse | null>(null);
  const [blendPosition, setBlendPosition] = useState<BlendPositionResponse | null>(null);

  // CCTP state
  const [sourceDomain, setSourceDomain] = useState<number>(6);
  const [bridgeAmount, setBridgeAmount] = useState<string>("5");
  const [fastTransfer, setFastTransfer] = useState<boolean>(true);
  const [sourceTxHash, setSourceTxHash] = useState<string>("");
  const [showManualHash, setShowManualHash] = useState<boolean>(false);
  const [attestationResult, setAttestationResult] = useState<IrisMessageEntry | null>(null);
  const [pollingAttestation, setPollingAttestation] = useState<boolean>(false);

  // Blend state
  const [blendAsset, setBlendAsset] = useState<"XLM" | "USDC">("XLM");
  const [blendAction, setBlendAction] = useState<"supply" | "withdraw">("supply");
  const [blendAmount, setBlendAmount] = useState<string>(defaultAmount || "10");

  // Shared status
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [lastStellarTx, setLastStellarTx] = useState<string | null>(null);

  const explorerNet =
    process.env.NEXT_PUBLIC_STELLAR_NETWORK === "mainnet" ? "public" : "testnet";
  const isTestnet = explorerNet === "testnet";

  const refreshBlendState = useCallback(async (): Promise<void> => {
    const [poolRes, posRes] = await Promise.all([
      apiFetch<BlendPoolResponse>("/v1/integrations/blend/pool").catch(() => null),
      apiFetch<BlendPositionResponse>("/v1/integrations/blend/position").catch(() => null),
    ]);
    if (poolRes) setBlendPool(poolRes);
    if (posRes) setBlendPosition(posRes);
  }, []);

  useEffect(() => {
    void apiFetch<CctpConfigResponse>("/v1/integrations/cctp/config")
      .then(setCctpConfig)
      .catch(() => {});
    void refreshBlendState();
  }, [refreshBlendState]);

  const domains =
    cctpConfig?.supportedSourceDomains && cctpConfig.supportedSourceDomains.length > 0
      ? cctpConfig.supportedSourceDomains
      : DEFAULT_SOURCE_DOMAINS;
  const selectedChain = domains.find((d) => d.domain === sourceDomain) ?? domains[0];

  const pollCircleAttestation = async (
    domainId: number,
    txHash: string
  ): Promise<IrisMessageEntry | null> => {
    setPollingAttestation(true);
    try {
      for (let attempt = 0; attempt < 25; attempt += 1) {
        const data = await apiFetch<IrisResponse>(
          `/v1/integrations/cctp/attestation?sourceDomain=${domainId}&txHash=${encodeURIComponent(
            txHash
          )}`
        ).catch(() => null);
        const first = data?.messages?.[0] ?? null;
        if (first) {
          setAttestationResult(first);
          if (first.status === "complete" && first.attestation && first.message) {
            return first;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 4000));
      }
      return null;
    } finally {
      setPollingAttestation(false);
    }
  };

  const handleBridgeFromEvm = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    const targetRecipient = userSmartAccountId || userStellarAddress;
    if (!targetRecipient) {
      setError("Activate your Passkey Smart Account before bridging USDC to Stellar.");
      return;
    }
    const parsedAmount = Number(bridgeAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Enter a valid USDC amount to bridge.");
      return;
    }

    setError(null);
    setSuccess(null);
    setLastStellarTx(null);
    setAttestationResult(null);
    setBusyLabel("Connecting EVM wallet...");

    try {
      const { burnTxHash } = await executeEvmCctpBurnToStellar({
        sourceChain: selectedChain,
        amountUsdc: parsedAmount,
        stellarRecipient: targetRecipient,
        fastTransfer,
        onStatus: (msg) => setBusyLabel(msg),
      });

      setSourceTxHash(burnTxHash);
      setBusyLabel("Waiting for Circle Iris attestation...");
      const attested = await pollCircleAttestation(selectedChain.domain, burnTxHash);
      if (attested?.attestation && attested?.message) {
        setSuccess(
          `Circle attestation complete for ${parsedAmount} USDC. Click Step 2 below to mint natively on Stellar (gasless).`
        );
      } else {
        setSuccess(
          `Burn confirmed on ${selectedChain.name} (${burnTxHash.slice(0, 10)}...). Circle Iris is still finalizing attestation; click Check Attestation in a moment.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "EVM CCTP burn failed");
    } finally {
      setBusyLabel(null);
    }
  };

  const handleFetchAttestation = async (): Promise<void> => {
    if (!sourceTxHash.trim()) {
      setError("Enter an EVM burn transaction hash (0x...) first.");
      return;
    }
    setError(null);
    setSuccess(null);
    setBusyLabel("Checking Circle Iris...");
    try {
      const data = await apiFetch<IrisResponse>(
        `/v1/integrations/cctp/attestation?sourceDomain=${selectedChain.domain}&txHash=${encodeURIComponent(
          sourceTxHash.trim()
        )}`
      );
      const first = data.messages?.[0] ?? null;
      if (!first) {
        setError("No CCTP message found yet on Circle Iris for this transaction hash.");
        setAttestationResult(null);
        return;
      }
      setAttestationResult(first);
      setSuccess(
        first.status === "complete"
          ? "Circle Iris attestation is complete and ready to mint on Stellar."
          : `Circle Iris status: ${first.status ?? "pending"}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to query Circle Iris");
    } finally {
      setBusyLabel(null);
    }
  };

  const handleMintOnStellarGasless = async (): Promise<void> => {
    if (!attestationResult?.message || !attestationResult?.attestation) {
      setError("Circle attestation is not complete yet.");
      return;
    }

    setError(null);
    setSuccess(null);
    setLastStellarTx(null);
    setBusyLabel("Minting native USDC on Stellar (gasless)...");

    try {
      const res = await apiFetch<{ status: string; hash: string }>(
        "/v1/integrations/cctp/relay-receive",
        {
          method: "POST",
          body: JSON.stringify({
            messageHex: attestationResult.message,
            attestationHex: attestationResult.attestation,
          }),
        }
      );
      setLastStellarTx(res.hash);
      setSuccess(`Native USDC minted directly into your Stellar Smart Account (${res.hash.slice(0, 10)}...)`);
      onBalanceChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mint USDC on Stellar");
    } finally {
      setBusyLabel(null);
    }
  };

  const handleFundBlendTestnetXlm = async (): Promise<void> => {
    setError(null);
    setSuccess(null);
    setLastStellarTx(null);
    setBusyLabel("Transferring 50 Testnet XLM to your Smart Account (gasless)...");
    try {
      const res = await apiFetch<{ status: string; hash: string; asset: string; amount: string }>(
        "/v1/integrations/blend/faucet",
        { method: "POST" }
      );
      setLastStellarTx(res.hash);
      setSuccess("Funded 50.00 Testnet XLM into your Smart Account for Blend v2.1 yield.");
      await refreshBlendState();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fund Testnet XLM");
    } finally {
      setBusyLabel(null);
    }
  };

  const handleBlendSubmit = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    if (!userSmartAccountId && !userStellarAddress) {
      setError("Passkey Smart Account is required for Blend v2.1 yield.");
      return;
    }
    const parsedAmount = Number(blendAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError(`Enter a valid ${blendAsset} amount.`);
      return;
    }

    const reserveContract =
      blendAsset === "XLM"
        ? blendPool?.xlmReserveContract ||
          "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
        : blendPool?.usdcReserveContract ||
          "CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU";

    setError(null);
    setSuccess(null);
    setLastStellarTx(null);
    setBusyLabel(
      blendAction === "supply"
        ? `Confirm Passkey to supply ${blendAsset} to Blend v2.1...`
        : `Confirm Passkey to withdraw ${blendAsset} from Blend v2.1...`
    );

    try {
      if (userSmartAccountId && blendPool) {
        const res =
          blendAction === "supply"
            ? await supplyBlendWithPasskey({
                poolId: blendPool.poolId,
                usdcReserveContract: reserveContract,
                smartAccountId: userSmartAccountId,
                amountUsdc: parsedAmount,
              })
            : await withdrawBlendWithPasskey({
                poolId: blendPool.poolId,
                usdcReserveContract: reserveContract,
                smartAccountId: userSmartAccountId,
                amountUsdc: parsedAmount,
              });
        setLastStellarTx(res.hash);
        setSuccess(
          blendAction === "supply"
            ? `Supplied ${parsedAmount.toFixed(2)} ${blendAsset} into Blend v2.1 (${res.hash.slice(0, 10)}...)`
            : `Withdrew ${parsedAmount.toFixed(2)} ${blendAsset} from Blend v2.1 (${res.hash.slice(0, 10)}...)`
        );
      } else if (userStellarAddress && blendAction === "supply") {
        const built = await apiFetch<{ unsignedTransaction: string }>(
          "/v1/integrations/blend/supply-xdr",
          {
            method: "POST",
            body: JSON.stringify({
              signerAddress: userStellarAddress,
              amountUsdc: parsedAmount,
            }),
          }
        );
        const hash = await signAndSubmitSorobanXdr({
          unsignedTransaction: built.unsignedTransaction,
          address: userStellarAddress,
        });
        setLastStellarTx(hash);
        setSuccess(`Supplied ${parsedAmount.toFixed(2)} ${blendAsset} to Blend v2.1 (${hash.slice(0, 10)}...)`);
      }
      await refreshBlendState();
      onBalanceChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Blend v2.1 transaction failed");
    } finally {
      setBusyLabel(null);
    }
  };

  const busy = busyLabel !== null || pollingAttestation;
  const isAttestationReady = Boolean(
    attestationResult?.status === "complete" &&
      attestationResult?.attestation &&
      attestationResult?.message
  );

  return (
    <div
      className={clsx("space-y-4", {
        "rounded-xl border border-zinc-800 bg-[#0c111b] p-5": !embedded,
      })}
    >
      {!embedded && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-3">
          <div>
            <h3 className="font-display text-[15px] font-semibold text-zinc-100">
              Stellar Treasury Rails
            </h3>
            <p className="text-[13px] text-zinc-400 mt-0.5">
              Bridge native USDC via Circle CCTP or earn Blend v2.1 yield on idle Smart Account balances.
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-zinc-800 bg-[#070a0f] p-1 text-[13px] shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab("cctp");
                setError(null);
                setSuccess(null);
              }}
              className={clsx("inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium", {
                "bg-emerald-500 text-zinc-950 font-semibold": currentTab === "cctp",
                "text-zinc-400 hover:text-zinc-200": currentTab !== "cctp",
              })}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" /> Circle CCTP Bridge
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("blend");
                setError(null);
                setSuccess(null);
              }}
              className={clsx("inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium", {
                "bg-emerald-500 text-zinc-950 font-semibold": currentTab === "blend",
                "text-zinc-400 hover:text-zinc-200": currentTab !== "blend",
              })}
            >
              <TrendingUp className="h-3.5 w-3.5" /> Blend v2.1 Yield
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 space-y-1.5">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
          {lastStellarTx && (
            <a
              href={`https://stellar.expert/explorer/${explorerNet}/tx/${lastStellarTx}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-200 hover:underline pl-6"
            >
              View on Stellar Expert ({lastStellarTx.slice(0, 10)}...)
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {currentTab === "cctp" && (
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-zinc-100">
                Bridge Native USDC to Stellar (Domain 27)
              </span>
              <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-emerald-400">
                Circle CCTP v2
              </span>
            </div>

            <form onSubmit={(e) => void handleBridgeFromEvm(e)} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Source Chain
                  </label>
                  <select
                    value={sourceDomain}
                    onChange={(e) => setSourceDomain(Number(e.target.value))}
                    className="w-full h-10 rounded-lg border border-zinc-800 bg-[#0c111b] px-3 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
                  >
                    {domains.map((d) => (
                      <option key={d.domain} value={d.domain}>
                        {d.name} (Domain {d.domain})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Amount (USDC)
                  </label>
                  <input
                    type="number"
                    required
                    min="0.1"
                    step="0.01"
                    value={bridgeAmount}
                    onChange={(e) => setBridgeAmount(e.target.value)}
                    className="w-full h-10 rounded-lg border border-zinc-800 bg-[#0c111b] px-3 text-xs font-mono tabular-nums text-zinc-100 focus:border-zinc-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-[#0c111b] px-3 py-2">
                <span className="text-[11px] text-zinc-400">Transfer Speed</span>
                <div className="inline-flex rounded-md border border-zinc-800 bg-[#070a0f] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setFastTransfer(true)}
                    className={clsx("rounded px-2.5 py-1 font-medium", {
                      "bg-zinc-100 text-zinc-950 font-semibold": fastTransfer,
                      "text-zinc-400 hover:text-zinc-200": !fastTransfer,
                    })}
                  >
                    Fast (~15s)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFastTransfer(false)}
                    className={clsx("rounded px-2.5 py-1 font-medium", {
                      "bg-zinc-100 text-zinc-950 font-semibold": !fastTransfer,
                      "text-zinc-400 hover:text-zinc-200": fastTransfer,
                    })}
                  >
                    Standard (0 fee)
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-zinc-500">
                <span>Recipient Smart Account</span>
                <span className="font-mono text-zinc-300">
                  {userSmartAccountId
                    ? `${userSmartAccountId.slice(0, 6)}...${userSmartAccountId.slice(-5)}`
                    : "Not activated"}
                </span>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors"
              >
                <Wallet className="h-3.5 w-3.5" />
                {busyLabel ? busyLabel : `1. Burn ${bridgeAmount} USDC on ${selectedChain.name}`}
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-zinc-200">
                2. Circle Attestation &amp; Gasless Stellar Mint
              </span>
              <button
                type="button"
                onClick={() => setShowManualHash(!showManualHash)}
                className="text-[11px] text-sky-400 hover:underline"
              >
                {showManualHash ? "Hide manual hash" : "Paste existing 0x txHash"}
              </button>
            </div>

            {(showManualHash || sourceTxHash) && (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={sourceTxHash}
                  onChange={(e) => setSourceTxHash(e.target.value)}
                  placeholder="EVM burn transaction hash (0x...)"
                  className="flex-1 h-9 rounded-lg border border-zinc-800 bg-[#0c111b] px-3 text-[11px] font-mono text-zinc-100 focus:border-zinc-600 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy || !sourceTxHash.trim()}
                  onClick={() => void handleFetchAttestation()}
                  className="rounded-lg border border-zinc-700 bg-[#0c111b] px-3 text-[11px] font-medium text-zinc-200 hover:border-zinc-600 disabled:opacity-50"
                >
                  Check
                </button>
              </div>
            )}

            {attestationResult && (
              <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#0c111b] px-3 py-2 text-[11px]">
                <span className="text-zinc-400">Circle Iris Status</span>
                <span
                  className={clsx("font-mono font-semibold uppercase", {
                    "text-emerald-400": isAttestationReady,
                    "text-amber-400": !isAttestationReady,
                  })}
                >
                  {attestationResult.status ?? "pending"}
                </span>
              </div>
            )}

            <button
              type="button"
              disabled={busy || !isAttestationReady}
              onClick={() => void handleMintOnStellarGasless()}
              className={clsx(
                "w-full rounded-xl py-2.5 text-xs font-semibold transition-colors disabled:opacity-50",
                {
                  "bg-sky-500 text-zinc-950 hover:bg-sky-400": isAttestationReady,
                  "border border-zinc-800 bg-[#0c111b] text-zinc-500 cursor-not-allowed":
                    !isAttestationReady,
                }
              )}
            >
              {isAttestationReady
                ? "2. Mint Native USDC to Smart Account (Gasless)"
                : "2. Complete Burn Above to Unlock Gasless Mint"}
            </button>

            {cctpConfig && (
              <div className="flex items-center justify-between pt-1 text-[10px] font-mono text-zinc-500">
                <span>MessageTransmitter (Domain 27)</span>
                <a
                  href={`https://stellar.expert/explorer/${explorerNet}/contract/${cctpConfig.messageTransmitter}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-zinc-400 hover:text-zinc-200"
                >
                  {cctpConfig.messageTransmitter.slice(0, 6)}...
                  {cctpConfig.messageTransmitter.slice(-4)}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {currentTab === "blend" && (
        <div className="space-y-4 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-200">
              Blend v2.1 Lending Reserve
            </span>
            <div className="inline-flex rounded-lg border border-zinc-800 bg-[#070a0f] p-0.5 text-[11px]">
              {(["XLM", "USDC"] as const).map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => {
                    setBlendAsset(sym);
                    setError(null);
                  }}
                  className={clsx("rounded-md px-3 py-1 font-medium transition-colors", {
                    "bg-emerald-500 text-zinc-950 font-semibold": blendAsset === sym,
                    "text-zinc-400 hover:text-zinc-200": blendAsset !== sym,
                  })}
                >
                  {sym}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-3">
              <div className="text-[10px] font-medium text-zinc-500">Est. Supply APY</div>
              <div className="mt-1 font-display text-base font-semibold tabular-nums text-emerald-400">
                {(blendAsset === "XLM" ? blendPool?.xlmMetrics : blendPool?.metrics)
                  ? `${(blendAsset === "XLM" ? blendPool?.xlmMetrics : blendPool?.metrics)!.estimatedSupplyApyPercent.toFixed(2)}%`
                  : "..."}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-3">
              <div className="text-[10px] font-medium text-zinc-500">Pool Utilization</div>
              <div className="mt-1 font-display text-base font-semibold tabular-nums text-zinc-100">
                {(blendAsset === "XLM" ? blendPool?.xlmMetrics : blendPool?.metrics)
                  ? `${(blendAsset === "XLM" ? blendPool?.xlmMetrics : blendPool?.metrics)!.utilizationPercent.toFixed(1)}%`
                  : "..."}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-3">
              <div className="text-[10px] font-medium text-zinc-500">Your Supplied</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-400">
                {blendAsset === "XLM"
                  ? `${blendPosition?.suppliedXlm ?? "0.00"} XLM`
                  : `$${blendPosition?.suppliedUsdc ?? "0.00"}`}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-3">
              <div className="text-[10px] font-medium text-zinc-500">Smart Account</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-zinc-100">
                {blendAsset === "XLM"
                  ? `${blendPosition?.walletXlm ?? "0.00"} XLM`
                  : `$${blendPosition?.walletBlendUsdc ?? "0.00"}`}
              </div>
            </div>
          </div>

          {isTestnet && blendAsset === "XLM" && Number(blendPosition?.walletXlm ?? "0") < 10 && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-[11px] text-sky-200 leading-relaxed">
                Fund 50 free Testnet XLM directly into your Passkey Smart Account (gasless) to test
                live Blend v2.1 Supply &amp; Withdraw right now.
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleFundBlendTestnetXlm()}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3 py-2 text-[11px] font-semibold text-zinc-950 hover:bg-sky-400 disabled:opacity-50"
              >
                <Droplets className="h-3.5 w-3.5" /> Get 50 Testnet XLM
              </button>
            </div>
          )}

          {isTestnet && blendAsset === "USDC" && Number(blendPosition?.walletBlendUsdc ?? "0") < 1 && (
            <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-3 text-[11px] text-zinc-400 leading-relaxed">
              Blend TestnetV2 uses its own reserve USDC token. Switch to <strong className="text-zinc-200">XLM</strong> above for instant 1-click Testnet funding, or obtain Blend Testnet USDC from{" "}
              <a
                href="https://testnet.blend.capital/"
                target="_blank"
                rel="noreferrer"
                className="text-sky-400 hover:underline"
              >
                testnet.blend.capital
              </a>
              .
            </div>
          )}

          <form
            onSubmit={(e) => void handleBlendSubmit(e)}
            className="rounded-xl border border-zinc-800 bg-[#070a0f] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-zinc-800 bg-[#0c111b] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setBlendAction("supply")}
                  className={clsx("rounded-md px-3 py-1 font-medium", {
                    "bg-zinc-100 text-zinc-950 font-semibold": blendAction === "supply",
                    "text-zinc-400 hover:text-zinc-200": blendAction !== "supply",
                  })}
                >
                  Supply
                </button>
                <button
                  type="button"
                  onClick={() => setBlendAction("withdraw")}
                  className={clsx("rounded-md px-3 py-1 font-medium", {
                    "bg-zinc-100 text-zinc-950 font-semibold": blendAction === "withdraw",
                    "text-zinc-400 hover:text-zinc-200": blendAction !== "withdraw",
                  })}
                >
                  Withdraw
                </button>
              </div>

              <button
                type="button"
                onClick={() => void refreshBlendState()}
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200"
              >
                <RefreshCw className="h-3 w-3" /> Sync Position
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                <span>
                  {blendAction === "supply"
                    ? `Amount to Supply (${blendAsset})`
                    : `Amount to Withdraw (${blendAsset})`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (blendAsset === "XLM") {
                      setBlendAmount(
                        blendAction === "supply"
                          ? blendPosition?.walletXlm ?? "10"
                          : blendPosition?.suppliedXlm ?? "0"
                      );
                    } else {
                      setBlendAmount(
                        blendAction === "supply"
                          ? blendPosition?.walletBlendUsdc ?? "10"
                          : blendPosition?.suppliedUsdc ?? "0"
                      );
                    }
                  }}
                  className="font-mono text-emerald-400 hover:underline"
                >
                  Max:{" "}
                  {blendAsset === "XLM"
                    ? blendAction === "supply"
                      ? blendPosition?.walletXlm ?? "0.00"
                      : blendPosition?.suppliedXlm ?? "0.00"
                    : blendAction === "supply"
                      ? blendPosition?.walletBlendUsdc ?? "0.00"
                      : blendPosition?.suppliedUsdc ?? "0.00"}
                </button>
              </div>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={blendAmount}
                onChange={(e) => setBlendAmount(e.target.value)}
                className="w-full h-10 rounded-lg border border-zinc-800 bg-[#0c111b] px-3 text-xs font-mono tabular-nums text-zinc-100 focus:border-zinc-600 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors"
            >
              {busyLabel
                ? busyLabel
                : blendAction === "supply"
                  ? `Supply ${blendAmount} ${blendAsset} to Blend v2.1 (1-Click Passkey)`
                  : `Withdraw ${blendAmount} ${blendAsset} from Blend v2.1 (1-Click Passkey)`}
            </button>

            {blendPool && (
              <div className="flex items-center justify-between pt-1 text-[10px] font-mono text-zinc-500">
                <span>
                  Pool Reserve:{" "}
                  {(blendAsset === "XLM" ? blendPool.xlmMetrics : blendPool.metrics)
                    ? `${(blendAsset === "XLM" ? blendPool.xlmMetrics : blendPool.metrics)!.totalSuppliedUsdc.toLocaleString()} ${blendAsset}`
                    : "..."}
                </span>
                <a
                  href={`https://stellar.expert/explorer/${explorerNet}/contract/${blendPool.poolId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-zinc-400 hover:text-zinc-200"
                >
                  Blend v2.1 Pool <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
};
