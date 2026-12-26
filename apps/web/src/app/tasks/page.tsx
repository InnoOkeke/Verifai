"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import clsx from "clsx";
import {
  Plus,
  LogOut,
  ArrowRight,
  AlertTriangle,
  Fingerprint,
  Building2,
  Briefcase,
  Search,
  X,
  Copy,
  Check,
  RefreshCw,
  ArrowDownLeft,
  ExternalLink,
  Clock,
  Wallet,
} from "lucide-react";
import { VerifaiLogo } from "@/components/VerifaiLogo";
import { StellarTreasuryPanel } from "@/components/StellarTreasuryPanel";
import { VerticalFilterMenu, VerticalIcon } from "@/components/VerticalFilterMenu";
import { CreateWorkOrderModal } from "@/components/CreateWorkOrderModal";
import {
  apiFetch,
  type EscrowPlatformConfig,
  type OracleSnapshot,
  type ReconciliationTask,
  type SmartAccountBalancesResponse,
  type SupportedSettlementAsset,
  type User,
} from "@/lib/api";
import { createPasskeySmartAccount } from "@/lib/smartAccount";
import { depositAssetFromStellarWallet } from "@/lib/stellarWallet";
import { getVerticalMeta } from "@/lib/verticals";

type WorkerTab = "available" | "my_jobs";
type BusinessTab = "all" | "open" | "needs_funding" | "in_review" | "completed";
type AccountModalTab = "deposit" | "cctp" | "blend";

const getNextActionBadge = (
  task: ReconciliationTask,
  isBusiness: boolean
): { label: string; tone: "emerald" | "amber" | "sky" | "zinc" } => {
  if (task.status === "completed" || task.status === "resolved") {
    return { label: "Settled", tone: "emerald" };
  }
  if (task.status === "disputed") {
    return { label: "Disputed", tone: "amber" };
  }
  if (task.status === "in_review") {
    return isBusiness
      ? { label: "Ready for Review", tone: "amber" }
      : { label: "In Review", tone: "sky" };
  }
  if (task.status === "approved") {
    return isBusiness
      ? { label: "Release Funds", tone: "emerald" }
      : { label: "Approved", tone: "emerald" };
  }
  if (task.status === "escrow_funded") {
    return { label: "Escrow Locked", tone: "emerald" };
  }
  if (task.status === "claimed" || task.status === "escrow_deployed") {
    return isBusiness
      ? { label: "Lock Escrow", tone: "amber" }
      : { label: "Awaiting Escrow", tone: "amber" };
  }
  return isBusiness
    ? { label: "Open", tone: "sky" }
    : { label: "Available", tone: "sky" };
};

const TasksPage = (): React.JSX.Element => {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [tasks, setTasks] = useState<ReconciliationTask[]>([]);
  const [oracleRates, setOracleRates] = useState<OracleSnapshot | null>(null);
  const [escrowConfig, setEscrowConfig] = useState<EscrowPlatformConfig | null>(null);
  const [balances, setBalances] = useState<SmartAccountBalancesResponse | null>(null);
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false);
  const [refreshingBal, setRefreshingBal] = useState<boolean>(false);
  const [showAccountModal, setShowAccountModal] = useState<boolean>(false);
  const [accountModalTab, setAccountModalTab] = useState<AccountModalTab>("deposit");
  const [depositAsset, setDepositAsset] = useState<SupportedSettlementAsset>("USDC");
  const [depositAmount, setDepositAmount] = useState<string>("5");
  const [depositBusy, setDepositBusy] = useState<boolean>(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [depositSuccess, setDepositSuccess] = useState<{ message: string; txHash: string } | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState<boolean>(false);
  const [filterVertical, setFilterVertical] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [workerTab, setWorkerTab] = useState<WorkerTab>("available");
  const [businessTab, setBusinessTab] = useState<BusinessTab>("all");
  const [passkeyBusy, setPasskeyBusy] = useState<boolean>(false);

  const loadWorkspaceData = useCallback(async (): Promise<void> => {
    try {
      // Fetch core auth + tasks in a single parallel round-trip (no waterfall)
      const [me, res] = await Promise.all([
        apiFetch<{ user: User }>("/v1/auth/me"),
        apiFetch<{ tasks: ReconciliationTask[] }>("/v1/tasks"),
      ]);
      setUser(me.user);
      setTasks(res.tasks);
      setLoading(false);

      // Load slower on-chain Soroban RPC data non-blocking in the background
      void apiFetch<OracleSnapshot>("/v1/oracle/rates")
        .then(setOracleRates)
        .catch(() => {});
      void apiFetch<EscrowPlatformConfig>("/v1/config/escrow")
        .then(setEscrowConfig)
        .catch(() => {});
      void apiFetch<SmartAccountBalancesResponse>("/v1/smart-account/balances")
        .then(setBalances)
        .catch(() => {});
    } catch {
      router.replace("/login");
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleCreatePasskey = async (): Promise<void> => {
    setError(null);
    setPasskeyBusy(true);
    try {
      const result = await createPasskeySmartAccount(user?.email || user?.name || "Verifai User");
      const res = await apiFetch<{ user: User }>("/v1/auth/wallet", {
        method: "PATCH",
        body: JSON.stringify({ smartAccountId: result.contractId }),
      });
      setUser(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create Passkey Smart Account");
    } finally {
      setPasskeyBusy(false);
    }
  };

  const handleCopySmartAccount = async (): Promise<void> => {
    if (!user?.smartAccountId) return;
    try {
      await navigator.clipboard.writeText(user.smartAccountId);
      setCopiedAddr(true);
      setTimeout(() => setCopiedAddr(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleRefreshBalances = async (): Promise<void> => {
    setRefreshingBal(true);
    try {
      const bal = await apiFetch<SmartAccountBalancesResponse>(
        "/v1/smart-account/balances?refresh=true"
      );
      setBalances(bal);
    } catch {
      // Ignore refresh failure
    } finally {
      setRefreshingBal(false);
    }
  };

  const handleDirectWalletDeposit = async (
    e: React.FormEvent<HTMLFormElement>
  ): Promise<void> => {
    e.preventDefault();
    if (!user?.smartAccountId) return;
    const parsedAmount = Number(depositAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setDepositError("Enter a valid deposit amount greater than 0.");
      return;
    }

    const assetMeta = escrowConfig?.assets[depositAsset];
    const issuer =
      assetMeta?.issuer ??
      (depositAsset === "EURC"
        ? "GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO"
        : depositAsset === "PYUSD"
          ? "GBT2KJDKUZYZTQPCSR57VZT5NJHI4H7FOB5LT5FPRWSR7I5B4FS3UU7G"
          : "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");

    setDepositError(null);
    setDepositSuccess(null);
    setDepositBusy(true);
    try {
      const res = await depositAssetFromStellarWallet({
        assetSymbol: depositAsset,
        assetIssuer: issuer,
        sacAddress: assetMeta?.sacAddress,
        destinationSmartAccount: user.smartAccountId,
        amount: parsedAmount,
      });
      setDepositSuccess({
        message: `Deposited ${parsedAmount.toFixed(2)} ${depositAsset} into your Smart Account.`,
        txHash: res.hash,
      });
      await handleRefreshBalances();
    } catch (err) {
      setDepositError(
        err instanceof Error ? err.message : `Failed to deposit ${depositAsset} from wallet`
      );
    } finally {
      setDepositBusy(false);
    }
  };

  const handleLogout = async (): Promise<void> => {
    await apiFetch("/v1/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen flex flex-col bg-verifai-grid">
        <header className="border-b border-zinc-800/90 bg-[#070a0f]">
          <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between">
            <VerifaiLogo size="sm" />
            <div className="h-8 w-36 rounded-lg bg-zinc-900 animate-pulse" />
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-8 w-full space-y-6">
          <div className="space-y-2">
            <div className="h-7 w-40 rounded-lg bg-zinc-900 animate-pulse" />
            <div className="h-4 w-72 rounded bg-zinc-900/80 animate-pulse" />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-24 rounded-xl border border-zinc-800/80 bg-[#0c111b] animate-pulse"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="h-40 rounded-2xl border border-zinc-800/80 bg-[#0c111b] animate-pulse"
              />
            ))}
          </div>
        </main>
      </div>
    );
  }

  const isBusiness = user.defaultRole === "business";

  const workerAvailableTasks = tasks.filter((t) => !t.workerId && t.status === "open");
  const workerMyTasks = tasks.filter((t) => t.workerId === user.id);
  const workerActiveTasks = workerMyTasks.filter(
    (t) => t.status !== "completed" && t.status !== "resolved"
  );
  const workerCompletedTasks = workerMyTasks.filter(
    (t) => t.status === "completed" || t.status === "resolved"
  );
  const workerTotalEarned = workerCompletedTasks.reduce((acc, t) => {
    const asset = (t.bountyAsset || "USDC").toUpperCase();
    const usdRate =
      oracleRates?.rates[asset]?.usdPrice ??
      (asset === "EURC" ? oracleRates?.rates.EUR?.usdPrice : undefined) ??
      1;
    return acc + Number(t.bountyUsdc || 0) * usdRate;
  }, 0);

  const businessNeedsAction = tasks.filter(
    (t) =>
      t.status === "claimed" ||
      t.status === "escrow_deployed" ||
      t.status === "in_review" ||
      t.status === "approved"
  );
  const businessCompleted = tasks.filter(
    (t) => t.status === "completed" || t.status === "resolved"
  );

  const roleScopedTasks = isBusiness
    ? tasks.filter((t) => {
        if (businessTab === "open") return t.status === "open";
        if (businessTab === "needs_funding") {
          return t.status === "claimed" || t.status === "escrow_deployed";
        }
        if (businessTab === "in_review") {
          return t.status === "in_review" || t.status === "approved";
        }
        if (businessTab === "completed") {
          return t.status === "completed" || t.status === "resolved";
        }
        return true;
      })
    : workerTab === "available"
      ? workerAvailableTasks
      : workerMyTasks;

  const verticalCounts = roleScopedTasks.reduce<Record<string, number>>((acc, item) => {
    acc[item.vertical] = (acc[item.vertical] ?? 0) + 1;
    return acc;
  }, {});

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredTasks = roleScopedTasks.filter((t) => {
    const matchesVertical = filterVertical === "all" || t.vertical === filterVertical;
    const matchesQuery =
      normalizedQuery.length === 0 ||
      t.title.toLowerCase().includes(normalizedQuery) ||
      t.description.toLowerCase().includes(normalizedQuery);
    return matchesVertical && matchesQuery;
  });

  const explorerNet =
    process.env.NEXT_PUBLIC_STELLAR_NETWORK === "mainnet" ? "public" : "testnet";
  const usdcBalance = balances?.balances.USDC ?? "0.00";
  const eurcBalance = balances?.balances.EURC ?? "0.00";
  const pyusdBalance = balances?.balances.PYUSD ?? "0.00";

  const usdcUsdPrice =
    balances?.usdPrices?.USDC ?? oracleRates?.rates.USDC?.usdPrice ?? 1;
  const eurcUsdPrice =
    balances?.usdPrices?.EURC ??
    oracleRates?.rates.EURC?.usdPrice ??
    oracleRates?.rates.EUR?.usdPrice ??
    1;
  const pyusdUsdPrice =
    balances?.usdPrices?.PYUSD ?? oracleRates?.rates.PYUSD?.usdPrice ?? 1;

  const usdcUsdValue =
    balances?.usdValues?.USDC ?? (Number(usdcBalance) * usdcUsdPrice).toFixed(2);
  const eurcUsdValue =
    balances?.usdValues?.EURC ?? (Number(eurcBalance) * eurcUsdPrice).toFixed(2);
  const pyusdUsdValue =
    balances?.usdValues?.PYUSD ?? (Number(pyusdBalance) * pyusdUsdPrice).toFixed(2);

  const computedTotalUsd = balances?.totalUsdBalance
    ? Number(balances.totalUsdBalance)
    : Number(usdcBalance) * usdcUsdPrice +
      Number(eurcBalance) * eurcUsdPrice +
      Number(pyusdBalance) * pyusdUsdPrice;
  const formattedTotalUsd = computedTotalUsd.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return (
    <div className="min-h-screen flex flex-col bg-verifai-grid">
      <header className="sticky top-0 z-20 border-b border-zinc-800/90 bg-[#070a0f]/95 backdrop-blur-xl">
        <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/">
              <VerifaiLogo size="sm" />
            </Link>
            <span className="h-4 w-px bg-zinc-800" />
            <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-zinc-400">
              {isBusiness ? (
                <>
                  <Building2 className="h-3.5 w-3.5 text-emerald-400" /> Business
                </>
              ) : (
                <>
                  <Briefcase className="h-3.5 w-3.5 text-sky-400" /> Worker
                </>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-[13px]">
            {user.smartAccountId ? (
              <button
                type="button"
                onClick={() => setShowAccountModal(true)}
                className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-[#0c111b] px-3.5 py-2 text-zinc-200 hover:border-zinc-700 transition-colors"
              >
                <Fingerprint className="h-4 w-4 text-emerald-400" />
                <span className="font-semibold tabular-nums">${formattedTotalUsd}</span>
                <span className="text-[11px] font-medium text-zinc-500">USD</span>
                <span className="hidden sm:inline text-zinc-600">|</span>
                <span className="hidden sm:inline font-mono text-xs text-zinc-400">
                  {user.smartAccountId.slice(0, 5)}...{user.smartAccountId.slice(-4)}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={passkeyBusy}
                onClick={() => void handleCreatePasskey()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#0c111b] px-3.5 py-2 font-medium text-zinc-100 hover:border-zinc-600 disabled:opacity-50"
              >
                <Fingerprint className="h-4 w-4 text-emerald-400" />
                {passkeyBusy ? "Deploying..." : "Activate Passkey"}
              </button>
            )}

            {isBusiness && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-zinc-950 hover:bg-emerald-400 transition-colors"
              >
                <Plus className="h-4 w-4" /> New Work Order
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200 transition-colors"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto max-w-6xl px-6 py-8 w-full space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-[28px] font-semibold tracking-tight text-zinc-50 leading-tight">
              {isBusiness ? "Work Orders" : "Work Queue"}
            </h1>
            <p className="text-[15px] text-zinc-400 mt-1">
              {isBusiness
                ? "Private company orders settled via Passkey Smart Account escrow."
                : "Verified specialist jobs with guaranteed Stellar escrow payouts."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {oracleRates && (
              <div className="hidden md:flex items-center gap-3 tabular-nums text-xs text-zinc-500">
                {["EUR", "GBP", "XLM"].map((sym) => {
                  const pt = oracleRates.rates[sym];
                  if (!pt) return null;
                  return (
                    <span key={sym}>
                      {sym} <span className="text-zinc-300 font-medium">${pt.usdPrice.toFixed(3)}</span>
                    </span>
                  );
                })}
              </div>
            )}
            {user.smartAccountId && (
              <button
                type="button"
                onClick={() => setShowAccountModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#0c111b] px-3.5 py-2 text-[13px] font-medium text-zinc-200 hover:border-zinc-700 transition-colors"
              >
                <ArrowDownLeft className="h-4 w-4 text-emerald-400" />
                {isBusiness ? "Deposit Funds" : "Smart Account"}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="rounded-xl border border-zinc-800 bg-[#0c111b] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-400">
                {isBusiness ? "Smart Account Balance" : "Available Balance"}
              </span>
              <button
                type="button"
                onClick={() => void handleRefreshBalances()}
                disabled={refreshingBal}
                className="text-zinc-500 hover:text-zinc-200 transition-colors"
                aria-label="Refresh balance"
              >
                <RefreshCw className={clsx("h-3.5 w-3.5", { "animate-spin": refreshingBal })} />
              </button>
            </div>
            <div className="mt-2 font-display text-2xl font-semibold tabular-nums text-emerald-400">
              ${formattedTotalUsd} <span className="text-xs font-medium text-zinc-500">USD</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums text-[11px] text-zinc-500">
              <span>USDC {usdcBalance}</span>
              <span>EURC {eurcBalance}</span>
              <span>PYUSD {pyusdBalance}</span>
            </div>
          </div>

          {isBusiness ? (
            <>
              <SummaryStat label="Work Orders" value={String(tasks.length)} />
              <SummaryStat
                label="Needs Action"
                value={String(businessNeedsAction.length)}
                accent={businessNeedsAction.length > 0 ? "amber" : "default"}
              />
              <SummaryStat label="Settled" value={String(businessCompleted.length)} />
            </>
          ) : (
            <>
              <SummaryStat
                label="Open Queue"
                value={String(workerAvailableTasks.length)}
                accent="sky"
              />
              <SummaryStat label="Active Jobs" value={String(workerActiveTasks.length)} />
              <SummaryStat
                label="Total Earned"
                value={`$${workerTotalEarned.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                accent="emerald"
              />
            </>
          )}
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
          {isBusiness ? (
            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-zinc-800 bg-[#0c111b] p-1 text-[13px]">
              {(
                [
                  { id: "all", label: "All", count: tasks.length },
                  {
                    id: "open",
                    label: "Open",
                    count: tasks.filter((t) => t.status === "open").length,
                  },
                  {
                    id: "needs_funding",
                    label: "Needs Escrow",
                    count: tasks.filter(
                      (t) => t.status === "claimed" || t.status === "escrow_deployed"
                    ).length,
                  },
                  {
                    id: "in_review",
                    label: "In Review",
                    count: tasks.filter(
                      (t) => t.status === "in_review" || t.status === "approved"
                    ).length,
                  },
                  { id: "completed", label: "Settled", count: businessCompleted.length },
                ] as Array<{ id: BusinessTab; label: string; count: number }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBusinessTab(tab.id)}
                  className={clsx(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors",
                    {
                      "bg-zinc-100 text-zinc-950 font-semibold": businessTab === tab.id,
                      "text-zinc-400 hover:text-zinc-100": businessTab !== tab.id,
                    }
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={clsx("font-mono text-[10px]", {
                      "text-zinc-600": businessTab === tab.id,
                      "text-zinc-500": businessTab !== tab.id,
                    })}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-[#0c111b] p-1 text-[13px] self-start">
              <button
                type="button"
                onClick={() => setWorkerTab("available")}
                className={clsx(
                  "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-medium transition-colors",
                  {
                    "bg-zinc-100 text-zinc-950 font-semibold": workerTab === "available",
                    "text-zinc-400 hover:text-zinc-100": workerTab !== "available",
                  }
                )}
              >
                <span>Available Queue</span>
                <span
                  className={clsx("font-mono text-[10px]", {
                    "text-zinc-600": workerTab === "available",
                    "text-zinc-500": workerTab !== "available",
                  })}
                >
                  {workerAvailableTasks.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setWorkerTab("my_jobs")}
                className={clsx(
                  "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-medium transition-colors",
                  {
                    "bg-zinc-100 text-zinc-950 font-semibold": workerTab === "my_jobs",
                    "text-zinc-400 hover:text-zinc-100": workerTab !== "my_jobs",
                  }
                )}
              >
                <span>My Jobs</span>
                <span
                  className={clsx("font-mono text-[10px]", {
                    "text-zinc-600": workerTab === "my_jobs",
                    "text-zinc-500": workerTab !== "my_jobs",
                  })}
                >
                  {workerMyTasks.length}
                </span>
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-none sm:w-64">
              <Search className="h-4 w-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search work orders..."
                className="h-10 w-full rounded-lg border border-zinc-800 bg-[#0c111b] pl-9 pr-8 text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <VerticalFilterMenu
              value={filterVertical}
              onChange={setFilterVertical}
              counts={verticalCounts}
              totalCount={roleScopedTasks.length}
            />
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-300">
            {error}
          </div>
        )}

        {filteredTasks.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-[#0c111b] p-12 text-center">
            <h2 className="text-base font-semibold text-zinc-100">
              {isBusiness
                ? "No work orders yet"
                : workerTab === "available"
                  ? "No open work orders in this vertical"
                  : "No active jobs yet"}
            </h2>
            <p className="mt-1.5 text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
              {isBusiness
                ? "Upload primary and reference files to detect variances automatically and lock a Stellar escrow bounty."
                : workerTab === "available"
                  ? "New specialist work orders appear here as businesses publish them."
                  : "Claim a task from the Available Queue to start earning verified payouts."}
            </p>
            {isBusiness && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" /> New Work Order
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredTasks.map((taskItem) => {
              const vMeta = getVerticalMeta(taskItem.vertical);
              const badge = getNextActionBadge(taskItem, isBusiness);
              return (
                <Link
                  key={taskItem.id}
                  href={`/tasks/${taskItem.id}`}
                  className="group rounded-2xl border border-zinc-800 bg-[#0c111b] p-5 hover:border-zinc-700 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-[#070a0f] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                          <VerticalIcon verticalId={vMeta.id} className="h-3 w-3 text-emerald-400" />
                          {taskItem.vertical === "custom" && taskItem.customVerticalLabel
                            ? taskItem.customVerticalLabel
                            : vMeta.label}
                        </span>
                        <span
                          className={clsx(
                            "rounded-md border px-2 py-0.5 text-[11px] font-medium",
                            {
                              "border-emerald-500/30 bg-emerald-500/10 text-emerald-300":
                                badge.tone === "emerald",
                              "border-amber-500/30 bg-amber-500/10 text-amber-300":
                                badge.tone === "amber",
                              "border-sky-500/30 bg-sky-500/10 text-sky-300":
                                badge.tone === "sky",
                              "border-zinc-700 bg-zinc-800 text-zinc-300": badge.tone === "zinc",
                            }
                          )}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <span className="tabular-nums text-[15px] font-semibold text-emerald-400 shrink-0">
                        {taskItem.bountyUsdc} {taskItem.bountyAsset || "USDC"}
                      </span>
                    </div>
                    <h2 className="font-display text-[17px] font-semibold text-zinc-100 group-hover:text-emerald-400 transition-colors">
                      {taskItem.title}
                    </h2>
                    <p className="mt-1.5 text-[13px] text-zinc-400 line-clamp-2 leading-relaxed">
                      {taskItem.description}
                    </p>
                  </div>

                  <div className="mt-4 pt-3.5 border-t border-zinc-800/80 flex items-center justify-between gap-2 text-[13px] text-zinc-400">
                    <div className="flex flex-wrap items-center gap-3">
                      {taskItem.reconciliationSummary.discrepancies.length > 0 ? (
                        <span className="inline-flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                          {taskItem.reconciliationSummary.discrepancies.length} flags
                        </span>
                      ) : (
                        <span className="text-zinc-400">
                          {taskItem.deliverableFormat || "Verified Audit Report"}
                        </span>
                      )}
                      {taskItem.deadlineAt && (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500">
                          <Clock className="h-3 w-3" />
                          Due {new Date(taskItem.deadlineAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-zinc-200 font-medium shrink-0">
                      {isBusiness
                        ? "Open"
                        : taskItem.workerId === user.id
                          ? "Continue"
                          : "Inspect"}{" "}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

      </main>

      {showAccountModal && user.smartAccountId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 overflow-y-auto"
          onClick={() => {
            setShowAccountModal(false);
            setAccountModalTab("deposit");
          }}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-[#0c111b] p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-zinc-50">
                  {isBusiness ? "Smart Account & Treasury" : "Passkey Smart Account"}
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  {isBusiness
                    ? "Fund exact task budgets, bridge USDC via Circle CCTP, or earn Blend v2.1 yield on idle balances."
                    : "Receive instant escrow payouts, bridge USDC via CCTP, or earn Blend v2.1 yield with 1-click Passkey."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAccountModal(false);
                  setAccountModalTab("deposit");
                }}
                className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-800 bg-[#070a0f] p-1 text-xs">
              {(
                [
                  { id: "deposit", label: "Direct Deposit" },
                  { id: "cctp", label: "Bridge (CCTP)" },
                  { id: "blend", label: "Yield (Blend)" },
                ] as Array<{ id: AccountModalTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAccountModalTab(tab.id)}
                  className={clsx("rounded-lg py-2 font-medium transition-colors", {
                    "bg-zinc-100 text-zinc-950 font-semibold": accountModalTab === tab.id,
                    "text-zinc-400 hover:text-zinc-100": accountModalTab !== tab.id,
                  })}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {accountModalTab === "deposit" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-medium text-zinc-400">
                      Total Combined Balance
                    </div>
                    <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-emerald-400">
                      ${formattedTotalUsd}{" "}
                      <span className="text-xs font-medium text-zinc-500">USD</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="inline-block rounded-md border border-zinc-800 bg-[#0c111b] px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                      Reflector SEP-40
                    </span>
                    <div className="mt-1 tabular-nums text-[11px] text-zinc-500">
                      1 EURC = ${eurcUsdPrice.toFixed(4)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-3">
                    <div className="text-[10px] font-medium text-zinc-500">USDC</div>
                    <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-zinc-100">
                      {usdcBalance}
                    </div>
                    <div className="mt-0.5 tabular-nums text-[11px] text-zinc-500">
                      ${usdcUsdValue} USD
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-3">
                    <div className="text-[10px] font-medium text-zinc-500">EURC</div>
                    <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-zinc-100">
                      {eurcBalance}
                    </div>
                    <div className="mt-0.5 tabular-nums text-[11px] text-zinc-500">
                      ${eurcUsdValue} USD
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-3">
                    <div className="text-[10px] font-medium text-zinc-500">PYUSD</div>
                    <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-zinc-100">
                      {pyusdBalance}
                    </div>
                    <div className="mt-0.5 tabular-nums text-[11px] text-zinc-500">
                      ${pyusdUsdValue} USD
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={(e) => void handleDirectWalletDeposit(e)}
                  className="rounded-xl border border-zinc-800 bg-[#070a0f] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-100">
                      Deposit from Stellar Wallet
                    </span>
                    <div className="inline-flex rounded-lg border border-zinc-800 bg-[#0c111b] p-0.5 text-[11px]">
                      {(["USDC", "EURC", "PYUSD"] as SupportedSettlementAsset[]).map((sym) => (
                        <button
                          key={sym}
                          type="button"
                          onClick={() => {
                            setDepositAsset(sym);
                            setDepositError(null);
                          }}
                          className={clsx("rounded-md px-2.5 py-1 font-medium transition-colors", {
                            "bg-emerald-500 text-zinc-950 font-semibold": depositAsset === sym,
                            "text-zinc-400 hover:text-zinc-200": depositAsset !== sym,
                          })}
                        >
                          {sym}
                        </button>
                      ))}
                    </div>
                  </div>

                  {depositError && (
                    <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-[11px] text-red-300">
                      {depositError}
                    </div>
                  )}
                  {depositSuccess && (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-300 space-y-1">
                      <div>{depositSuccess.message}</div>
                      <a
                        href={`https://stellar.expert/explorer/${explorerNet}/tx/${depositSuccess.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-200 hover:underline"
                      >
                        Stellar Expert ({depositSuccess.txHash.slice(0, 10)}...)
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <input
                      type="number"
                      required
                      min="0.1"
                      step="0.01"
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                      placeholder="Amount"
                      className="w-28 h-10 rounded-lg border border-zinc-800 bg-[#0c111b] px-3 text-xs font-mono tabular-nums text-zinc-100 focus:border-zinc-600 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={depositBusy}
                      className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors"
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      {depositBusy
                        ? `Depositing ${depositAsset}...`
                        : `Deposit ${depositAmount || "0"} ${depositAsset}`}
                    </button>
                  </div>
                </form>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-zinc-400">
                      Or Transfer Manually (Exchange / Air-Gapped Treasury)
                    </span>
                    <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-400 uppercase">
                      {explorerNet}
                    </span>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-[#070a0f] p-3 font-mono text-xs text-zinc-200 break-all select-all">
                    {user.smartAccountId}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleCopySmartAccount()}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-[#070a0f] py-2.5 text-xs font-semibold text-zinc-100 hover:border-zinc-600 transition-colors"
                  >
                    {copiedAddr ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" /> Address Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy Address
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRefreshBalances()}
                    disabled={refreshingBal}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-[#070a0f] px-3.5 py-2.5 text-xs font-medium text-zinc-200 hover:border-zinc-700"
                  >
                    <RefreshCw className={clsx("h-3.5 w-3.5", { "animate-spin": refreshingBal })} />
                    Refresh
                  </button>
                </div>

                <div className="flex items-center justify-between border-t border-zinc-800 pt-3 text-[11px] text-zinc-500">
                  {explorerNet === "testnet" ? (
                    <a
                      href="https://faucet.circle.com/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                    >
                      Circle Testnet USDC / EURC Faucet <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <span>Zero trustlines required for Soroban Smart Accounts</span>
                  )}
                  <a
                    href={`https://stellar.expert/explorer/${explorerNet}/contract/${user.smartAccountId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-zinc-300 hover:text-zinc-100"
                  >
                    Explorer <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}

            {accountModalTab === "cctp" && (
              <StellarTreasuryPanel
                embedded
                mode="cctp"
                userSmartAccountId={user.smartAccountId}
                userStellarAddress={user.stellarAddress}
                defaultAmount="5"
                onBalanceChanged={() => void handleRefreshBalances()}
              />
            )}

            {accountModalTab === "blend" && (
              <StellarTreasuryPanel
                embedded
                mode="blend"
                userSmartAccountId={user.smartAccountId}
                userStellarAddress={user.stellarAddress}
                defaultAmount="10"
                onBalanceChanged={() => void handleRefreshBalances()}
              />
            )}
          </div>
        </div>
      )}

      {isBusiness && showCreate && (
        <CreateWorkOrderModal
          onClose={() => setShowCreate(false)}
          onCreated={(taskId) => {
            setShowCreate(false);
            router.push(`/tasks/${taskId}`);
          }}
        />
      )}
    </div>
  );
};

interface SummaryStatProps {
  label: string;
  value: string;
  accent?: "default" | "emerald" | "amber" | "sky";
}

const SummaryStat = ({
  label,
  value,
  accent = "default",
}: SummaryStatProps): React.JSX.Element => {
  return (
    <div className="rounded-xl border border-zinc-800 bg-[#0c111b] p-5 flex flex-col justify-between">
      <div className="text-xs font-medium text-zinc-400">{label}</div>
      <div
        className={clsx("mt-2 font-display text-2xl font-semibold tabular-nums", {
          "text-zinc-100": accent === "default",
          "text-emerald-400": accent === "emerald",
          "text-amber-400": accent === "amber",
          "text-sky-400": accent === "sky",
        })}
      >
        {value}
      </div>
    </div>
  );
};

export default TasksPage;
