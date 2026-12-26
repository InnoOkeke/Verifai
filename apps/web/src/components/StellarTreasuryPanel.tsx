"use client";

import React, { useEffect, useState } from "react";
import clsx from "clsx";
import { ArrowLeftRight, TrendingUp, ExternalLink, CheckCircle2 } from "lucide-react";
import {
  apiFetch,
  type BlendPoolResponse,
  type CctpConfigResponse,
} from "@/lib/api";
import { signAndSubmitSorobanXdr } from "@/lib/stellarWallet";
import { supplyBlendWithPasskey } from "@/lib/smartAccountEscrow";

interface StellarTreasuryPanelProps {
  userSmartAccountId?: string | null;
  userStellarAddress: string | null;
  defaultAmount: string;
  embedded?: boolean;
  mode?: "cctp" | "blend";
}

interface IrisMessageEntry {
  message?: string;
  attestation?: string;
  status?: string;
}

interface IrisResponse {
  messages?: IrisMessageEntry[];
}

export const StellarTreasuryPanel = ({
  userSmartAccountId,
  userStellarAddress,
  defaultAmount,
  embedded = false,
  mode,
}: StellarTreasuryPanelProps): React.JSX.Element => {
  const [activeTab, setActiveTab] = useState<"cctp" | "blend">(mode ?? "cctp");
  const currentTab = mode ?? activeTab;
  const [cctpConfig, setCctpConfig] = useState<CctpConfigResponse | null>(null);
  const [blendPool, setBlendPool] = useState<BlendPoolResponse | null>(null);

  const [sourceDomain, setSourceDomain] = useState<number>(6);
  const [sourceTxHash, setSourceTxHash] = useState<string>("");
  const [attestationResult, setAttestationResult] = useState<IrisMessageEntry | null>(null);
  const [supplyAmount, setSupplyAmount] = useState<string>(defaultAmount);

  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const explorerNet =
    process.env.NEXT_PUBLIC_STELLAR_NETWORK === "mainnet" ? "public" : "testnet";

  useEffect(() => {
    void apiFetch<CctpConfigResponse>("/v1/integrations/cctp/config")
      .then(setCctpConfig)
      .catch(() => {});
    void apiFetch<BlendPoolResponse>("/v1/integrations/blend/pool")
      .then(setBlendPool)
      .catch(() => {});
  }, []);

  const handleFetchAttestation = async (
    e: React.FormEvent<HTMLFormElement>
  ): Promise<void> => {
    e.preventDefault();
    if (!sourceTxHash.trim()) return;
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const data = await apiFetch<IrisResponse>(
        `/v1/integrations/cctp/attestation?sourceDomain=${sourceDomain}&txHash=${encodeURIComponent(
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
      setSuccess(`Circle Iris status: ${first.status ?? "found"}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to query Circle Iris");
    } finally {
      setBusy(false);
    }
  };

  const handleClaimCctpOnStellar = async (): Promise<void> => {
    if (!userStellarAddress) {
      setError("Connect your Stellar wallet (Varial / MetaMask) to submit CCTP receive_message.");
      return;
    }
    if (!attestationResult?.message || !attestationResult?.attestation) {
      setError("Attestation is not complete yet.");
      return;
    }

    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const built = await apiFetch<{ unsignedTransaction: string }>(
        "/v1/integrations/cctp/receive-xdr",
        {
          method: "POST",
          body: JSON.stringify({
            signerAddress: userStellarAddress,
            messageHex: attestationResult.message,
            attestationHex: attestationResult.attestation,
          }),
        }
      );
      const hash = await signAndSubmitSorobanXdr({
        unsignedTransaction: built.unsignedTransaction,
        address: userStellarAddress,
      });
      setSuccess(`Native USDC minted on Stellar via Circle CCTP (${hash.slice(0, 10)}...)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit CCTP mint on Stellar");
    } finally {
      setBusy(false);
    }
  };

  const handleSupplyToBlend = async (
    e: React.FormEvent<HTMLFormElement>
  ): Promise<void> => {
    e.preventDefault();
    if (!userSmartAccountId && !userStellarAddress) {
      setError("Passkey Smart Account is required to supply to Blend v2.1.");
      return;
    }
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      if (userSmartAccountId && blendPool) {
        const res = await supplyBlendWithPasskey({
          poolId: blendPool.poolId,
          usdcReserveContract: blendPool.usdcReserveContract,
          smartAccountId: userSmartAccountId,
          amountUsdc: Number(supplyAmount),
        });
        setSuccess(
          `Supplied ${supplyAmount} USDC from your Smart Account to Blend v2.1 (${res.hash.slice(0, 10)}...)`
        );
      } else if (userStellarAddress) {
        const built = await apiFetch<{ unsignedTransaction: string }>(
          "/v1/integrations/blend/supply-xdr",
          {
            method: "POST",
            body: JSON.stringify({
              signerAddress: userStellarAddress,
              amountUsdc: Number(supplyAmount),
            }),
          }
        );
        const hash = await signAndSubmitSorobanXdr({
          unsignedTransaction: built.unsignedTransaction,
          address: userStellarAddress,
        });
        setSuccess(`Supplied ${supplyAmount} USDC to Blend v2.1 Pool (${hash.slice(0, 10)}...)`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to supply USDC to Blend v2.1");
    } finally {
      setBusy(false);
    }
  };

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
              Stellar Treasury Rails (Cross-Chain Funding &amp; Yield)
            </h3>
            <p className="text-[13px] text-zinc-400 mt-0.5">
              Bridge USDC from Ethereum/Base/Solana via Circle CCTP or deploy idle USDC into Blend v2.1.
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
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 inline-flex items-center gap-2 w-full">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {currentTab === "cctp" && (
        <div
          className={clsx("grid grid-cols-1 gap-4 text-xs", {
            "lg:grid-cols-2 gap-5": !embedded,
          })}
        >
          <div className="rounded-lg border border-zinc-800 bg-[#070a0f] p-4 space-y-2">
            <div className="font-semibold text-zinc-200">
              Stellar Domain {cctpConfig?.stellarDomain ?? 27} Official Contracts
            </div>
            {cctpConfig ? (
              <div className="space-y-1.5 font-mono text-[11px] text-zinc-400">
                <div className="flex justify-between gap-2">
                  <span>CctpForwarder:</span>
                  <a
                    href={`https://stellar.expert/explorer/${explorerNet}/contract/${cctpConfig.cctpForwarder}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-400 hover:underline inline-flex items-center gap-1"
                  >
                    {cctpConfig.cctpForwarder.slice(0, 8)}...{cctpConfig.cctpForwarder.slice(-5)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="flex justify-between gap-2">
                  <span>MessageTransmitter:</span>
                  <a
                    href={`https://stellar.expert/explorer/${explorerNet}/contract/${cctpConfig.messageTransmitter}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sky-400 hover:underline inline-flex items-center gap-1"
                  >
                    {cctpConfig.messageTransmitter.slice(0, 8)}...{cctpConfig.messageTransmitter.slice(-5)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="flex justify-between gap-2">
                  <span>TokenMessengerMinter:</span>
                  <span className="text-zinc-300">
                    {cctpConfig.tokenMessengerMinter.slice(0, 8)}...{cctpConfig.tokenMessengerMinter.slice(-5)}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-zinc-500">Loading CCTP contracts...</p>
            )}
          </div>

          <form onSubmit={(e) => void handleFetchAttestation(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={sourceDomain}
                onChange={(e) => setSourceDomain(Number(e.target.value))}
                className="rounded-lg border border-zinc-800 bg-[#070a0f] px-3 py-2 text-xs text-zinc-100"
              >
                {(cctpConfig?.supportedSourceDomains ?? [
                  { domain: 6, name: "Base Sepolia" },
                  { domain: 0, name: "Ethereum Sepolia" },
                ]).map((d) => (
                  <option key={d.domain} value={d.domain}>
                    {d.name} (D{d.domain})
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={sourceTxHash}
                onChange={(e) => setSourceTxHash(e.target.value)}
                placeholder="Source chain burn txHash (0x...)"
                className="sm:col-span-2 rounded-lg border border-zinc-800 bg-[#070a0f] px-3 py-2 text-xs font-mono text-zinc-100"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-2 text-xs font-semibold text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
              >
                {busy ? "Checking Circle Iris..." : "1. Fetch Circle Attestation"}
              </button>

              {attestationResult?.attestation && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleClaimCctpOnStellar()}
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  2. Mint Native USDC on Stellar
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {currentTab === "blend" && (
        <div
          className={clsx("grid grid-cols-1 gap-4 text-xs", {
            "lg:grid-cols-2 gap-5": !embedded,
          })}
        >
          <div className="rounded-lg border border-zinc-800 bg-[#070a0f] p-4 space-y-2">
            <div className="font-semibold text-zinc-200">Live Blend v2.1 Lending Pool</div>
            {blendPool ? (
              <div className="space-y-1.5 font-mono text-[11px] text-zinc-400">
                <div className="flex justify-between gap-2">
                  <span>Pool Contract:</span>
                  <a
                    href={`https://stellar.expert/explorer/${explorerNet}/contract/${blendPool.poolId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-400 hover:underline inline-flex items-center gap-1"
                  >
                    {blendPool.poolId.slice(0, 8)}...{blendPool.poolId.slice(-5)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <div className="flex justify-between gap-2">
                  <span>USDC Reserve:</span>
                  <span className="text-zinc-300">
                    {blendPool.usdcReserveContract.slice(0, 8)}...{blendPool.usdcReserveContract.slice(-5)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Live On-Chain Reserve:</span>
                  <span className="text-emerald-400">
                    {blendPool.reserve ? "Active (Verified via Soroban RPC)" : "Reachable"}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-zinc-500">Loading live Blend v2.1 pool state...</p>
            )}
          </div>

          <form onSubmit={(e) => void handleSupplyToBlend(e)} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Deposit Earned USDC into Blend v2.1 Pool
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={supplyAmount}
                onChange={(e) => setSupplyAmount(e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-[#070a0f] px-3 py-2 text-xs font-mono text-zinc-100"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {busy ? "Building Blend Tx..." : "Supply USDC to Blend v2.1"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
